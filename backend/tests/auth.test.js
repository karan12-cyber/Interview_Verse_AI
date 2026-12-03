const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

process.env.JWT_SECRET = 'test_jwt_secret_for_automated_verification_only_32chars';
process.env.JWT_REFRESH_SECRET = 'test_refresh_secret_for_automated_verification_only';
process.env.FRONTEND_URL = 'http://localhost:5173';
process.env.DISABLE_RATE_LIMIT = 'true';
process.env.SHOW_OTP_ON_PAGE = 'false';

const { app } = require('../index');
const User = require('../models/User');
const { generateAccessToken } = require('../services/tokenService');
const emailService = require('../services/emailService');
const { upsertGoogleUser } = require('../config/passport');
const { createRateLimiter } = require('../middleware/rateLimitMiddleware');

let mongoServer;
let server;
let baseUrl;
const sentEmails = [];

function extractOtpFromEmail(email) {
  const match = email.text.match(/verification code is:\s*(\d{6})/);
  return match ? match[1] : null;
}

function extractResetTokenFromEmail(email) {
  const match = email.text.match(/\/reset-password\/([a-f0-9]+)/i);
  return match ? match[1] : null;
}

function extractRefreshCookie(res) {
  const setCookie = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  const raw = setCookie.find((c) => c.startsWith('iv_refresh_token='));
  if (!raw) return null;
  return raw.split(';')[0];
}

async function api(path, { method = 'GET', body, token, cookie, headers = {} } = {}) {
  const reqHeaders = { ...headers };
  if (body !== undefined && !reqHeaders['Content-Type']) {
    reqHeaders['Content-Type'] = 'application/json';
  }
  if (token) {
    reqHeaders.Authorization = `Bearer ${token}`;
  }
  if (cookie) {
    reqHeaders.Cookie = cookie;
  }

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: reqHeaders,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    redirect: 'manual',
  });

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();
  return { res, data, cookie: extractRefreshCookie(res) };
}

test.before(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());

  emailService.setTransporter({
    async sendMail(mail) {
      sentEmails.push(mail);
      return { messageId: `test-${sentEmails.length}@local` };
    },
  });

  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

test.after(async () => {
  emailService.setTransporter(null);
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await mongoose.disconnect();
  if (mongoServer) {
    await mongoServer.stop();
  }
});

test.beforeEach(async () => {
  sentEmails.length = 0;
  await User.deleteMany({});
});

test('TEST 1 & 7 & 10: Register saves hashed password, sends OTP, rejects duplicate email, and blocks unverified login', async () => {
  const reg = await api('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Alice Candidate',
      email: 'alice@example.com',
      targetRole: 'Full Stack Developer',
      password: 'Password123!',
      confirmPassword: 'Password123!',
      agreeTerms: true,
    },
  });

  assert.equal(reg.res.status, 201);
  assert.equal(reg.data.success, true);
  assert.equal(reg.data.requireOtp, true);
  assert.equal(JSON.stringify(reg.data).match(/\b\d{6}\b/), null, 'OTP must not be exposed in API response');

  // Verify email sent via Nodemailer
  assert.equal(sentEmails.length, 1);
  const otp = extractOtpFromEmail(sentEmails[0]);
  assert.match(otp, /^\d{6}$/);

  // Verify DB state: password hashed, OTP hashed, not verified yet
  const dbUser = await User.findOne({ email: 'alice@example.com' }).select('+passwordHash +otpCode');
  assert.ok(dbUser);
  assert.equal(dbUser.isVerified, false);
  assert.equal(dbUser.status, 'pending');
  assert.notEqual(dbUser.passwordHash, 'Password123!');
  assert.ok(dbUser.passwordHash.startsWith('$2'));
  assert.notEqual(dbUser.otpCode, otp);

  // TEST 7: Duplicate email registration rejected
  const dup = await api('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Alice Duplicate',
      email: 'ALICE@example.com',
      password: 'Password123!',
      confirmPassword: 'Password123!',
      agreeTerms: true,
    },
  });
  assert.equal(dup.res.status, 409);

  // TEST 10: Unverified account login rejected
  const unverifiedLogin = await api('/api/auth/login', {
    method: 'POST',
    body: {
      email: 'alice@example.com',
      password: 'Password123!',
    },
  });
  assert.equal(unverifiedLogin.res.status, 403);
  assert.equal(unverifiedLogin.data.requireOtp, true);
});

test('Registration requires explicit acceptance of the Terms of Service', async () => {
  const registration = await api('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Terms Candidate',
      email: 'terms@example.com',
      password: 'Password123!',
      confirmPassword: 'Password123!',
    },
  });

  assert.equal(registration.res.status, 400);
  assert.match(registration.data.message, /Terms of Service/i);
});

test('TEST 3 & 4: Verify correct OTP activates account and prevents reuse; wrong OTP rejected and locked after 5 attempts', async () => {
  await api('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Bob Tester',
      email: 'bob@example.com',
      password: 'Password123!',
      confirmPassword: 'Password123!',
      agreeTerms: true,
    },
  });

  const otp = extractOtpFromEmail(sentEmails[0]);
  const wrongOtp = otp === '000000' ? '111111' : '000000';

  // TEST 4: Reject incorrect OTP and lock on 5th failed attempt
  for (let i = 1; i <= 4; i += 1) {
    const bad = await api('/api/auth/verify-otp', {
      method: 'POST',
      body: { email: 'bob@example.com', otp: wrongOtp },
    });
    assert.equal(bad.res.status, 400);
  }
  const fifthBad = await api('/api/auth/verify-otp', {
    method: 'POST',
    body: { email: 'bob@example.com', otp: wrongOtp },
  });
  assert.equal(fifthBad.res.status, 429);

  // Even the old correct OTP should now fail because OTP was invalidated
  const afterLock = await api('/api/auth/verify-otp', {
    method: 'POST',
    body: { email: 'bob@example.com', otp },
  });
  assert.equal(afterLock.res.status, 400);

  // Bypass cooldown in DB for resend and verify TEST 3
  await User.updateOne({ email: 'bob@example.com' }, { otpLastSentAt: new Date(Date.now() - 35000) });
  const resent = await api('/api/auth/resend-otp', {
    method: 'POST',
    body: { email: 'bob@example.com' },
  });
  assert.equal(resent.res.status, 200);
  const newOtp = extractOtpFromEmail(sentEmails[1]);

  const verified = await api('/api/auth/verify-otp', {
    method: 'POST',
    body: { email: 'bob@example.com', otp: newOtp },
  });
  assert.equal(verified.res.status, 200);
  assert.ok(verified.data.token);
  assert.equal(verified.data.user.isVerified, true);
  assert.equal(verified.data.user.status, 'active');

  // Prevent OTP reuse
  const reuse = await api('/api/auth/verify-otp', {
    method: 'POST',
    body: { email: 'bob@example.com', otp: newOtp },
  });
  assert.equal(reuse.res.status, 400);
});

test('TEST 5 & 6: Reject expired OTP and enforce resend OTP cooldown', async () => {
  await api('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Cara Expiry',
      email: 'cara@example.com',
      password: 'Password123!',
      agreeTerms: true,
    },
  });
  const otp = extractOtpFromEmail(sentEmails[0]);

  // TEST 6: Immediate resend hits 30s cooldown
  const tooSoon = await api('/api/auth/resend-otp', {
    method: 'POST',
    body: { email: 'cara@example.com' },
  });
  assert.equal(tooSoon.res.status, 429);
  assert.ok(tooSoon.data.retryAfter >= 1);

  // TEST 5: Expire OTP in DB
  await User.updateOne({ email: 'cara@example.com' }, { otpExpires: new Date(Date.now() - 1000) });
  const expired = await api('/api/auth/verify-otp', {
    method: 'POST',
    body: { email: 'cara@example.com', otp },
  });
  assert.equal(expired.res.status, 400);
  assert.match(expired.data.message, /expired/i);
});

test('TEST 8, 9, 13, 14: Login, wrong password rejection, refresh rotation, /me protection, and logout invalidation', async () => {
  await api('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Dan Developer',
      email: 'dan@example.com',
      password: 'StrongPassword1',
      agreeTerms: true,
    },
  });
  const otp = extractOtpFromEmail(sentEmails[0]);
  await api('/api/auth/verify-otp', {
    method: 'POST',
    body: { email: 'dan@example.com', otp },
  });

  // TEST 9: Reject wrong password
  const badLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'dan@example.com', password: 'WrongPassword99' },
  });
  assert.equal(badLogin.res.status, 401);

  // TEST 8: Login with valid credentials
  const loginRes = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'dan@example.com', password: 'StrongPassword1', rememberMe: true },
  });
  assert.equal(loginRes.res.status, 200);
  assert.ok(loginRes.data.token);
  assert.ok(loginRes.cookie);

  // TEST 13: Unauthenticated protected route fails, authenticated succeeds
  const unauthMe = await api('/api/auth/me');
  assert.equal(unauthMe.res.status, 401);

  const authMe = await api('/api/auth/me', { token: loginRes.data.token });
  assert.equal(authMe.res.status, 200);
  assert.equal(authMe.data.user.email, 'dan@example.com');

  // Refresh token rotation
  const refreshed = await api('/api/auth/refresh', {
    method: 'POST',
    cookie: loginRes.cookie,
  });
  assert.equal(refreshed.res.status, 200);
  assert.ok(refreshed.data.token);
  assert.ok(refreshed.cookie);

  // Old refresh token is invalidated after rotation
  const replayOldRefresh = await api('/api/auth/refresh', {
    method: 'POST',
    cookie: loginRes.cookie,
  });
  assert.equal(replayOldRefresh.res.status, 401);

  // TEST 14: Logout revokes active refresh token
  const logoutRes = await api('/api/auth/logout', {
    method: 'POST',
    cookie: refreshed.cookie,
  });
  assert.equal(logoutRes.res.status, 200);

  const refreshAfterLogout = await api('/api/auth/refresh', {
    method: 'POST',
    cookie: refreshed.cookie,
  });
  assert.equal(refreshAfterLogout.res.status, 401);
});

test('authenticated profile API returns and persists only the current user profile fields', async () => {
  const user = await User.create({
    name: 'Profile Owner',
    email: 'profile-owner@example.com',
    avatarUrl: 'https://example.com/profile-owner.jpg',
    role: 'student',
    isVerified: true,
    status: 'active',
  });
  const otherUser = await User.create({
    name: 'Other Account',
    email: 'other-profile@example.com',
    role: 'student',
    isVerified: true,
    status: 'active',
  });
  const token = generateAccessToken(user);

  const initialProfile = await api('/api/auth/me', { token });
  assert.equal(initialProfile.res.status, 200);
  assert.equal(initialProfile.data.user.name, 'Profile Owner');
  assert.equal(initialProfile.data.user.email, 'profile-owner@example.com');
  assert.equal(initialProfile.data.user.targetRole, 'Full Stack Developer');
  assert.equal(initialProfile.data.user.education, '');
  assert.equal(initialProfile.data.user.avatarUrl, 'https://example.com/profile-owner.jpg');

  const update = await api('/api/auth/me/profile', {
    method: 'PUT',
    token,
    body: {
      name: 'Updated Profile Owner',
      targetRole: 'Backend Engineer',
      education: 'Computer Science',
      experienceLevel: 'entry',
      location: 'Pune',
      bio: 'Building web applications.',
    },
  });
  assert.equal(update.res.status, 200);
  assert.equal(update.data.user.name, 'Updated Profile Owner');
  assert.equal(update.data.user.education, 'Computer Science');
  assert.equal(update.data.user.location, 'Pune');

  const persisted = await User.findById(user._id);
  assert.equal(persisted.bio, 'Building web applications.');
  assert.equal(persisted.experienceLevel, 'entry');
  const refreshedProfile = await api('/api/auth/me', { token });
  assert.equal(refreshedProfile.data.user.name, 'Updated Profile Owner');
  assert.equal(refreshedProfile.data.user.bio, 'Building web applications.');

  const forbidden = await api('/api/auth/me/profile', {
    method: 'PUT',
    token,
    body: { email: 'changed@example.com' },
  });
  assert.equal(forbidden.res.status, 422);
  assert.equal((await User.findById(user._id)).email, 'profile-owner@example.com');

  const suppliedId = await api('/api/auth/me/profile', {
    method: 'PUT',
    token,
    body: { userId: String(otherUser._id), name: 'Attempted cross-account update' },
  });
  assert.equal(suppliedId.res.status, 422);
  assert.equal((await User.findById(otherUser._id)).name, 'Other Account');

  const removedAvatar = await api('/api/auth/me/avatar', { method: 'DELETE', token });
  assert.equal(removedAvatar.res.status, 200);
  assert.equal(removedAvatar.data.user.avatarUrl, null);
  assert.equal((await User.findById(user._id)).avatarUrl, null);
});

test('profile avatar upload enforces the 5 MB limit and reports missing Cloudinary configuration', async () => {
  const user = await User.create({
    name: 'Avatar Owner',
    email: 'avatar-owner@example.com',
    role: 'student',
    isVerified: true,
    status: 'active',
  });
  const token = generateAccessToken(user);
  const configNames = ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'];
  const originalConfig = configNames.map((name) => [name, process.env[name]]);
  configNames.forEach((name) => delete process.env[name]);

  try {
    const form = new FormData();
    form.append('avatar', new Blob([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])], { type: 'image/png' }), 'avatar.png');
    const response = await fetch(`${baseUrl}/api/auth/me/avatar`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    });
    const result = await response.json();
    assert.equal(response.status, 503);
    assert.match(result.message, /CLOUDINARY_CLOUD_NAME/);

    const oversized = new FormData();
    oversized.append(
      'avatar',
      new Blob([Buffer.alloc(5 * 1024 * 1024 + 1)], { type: 'image/png' }),
      'large.png'
    );
    const oversizedResponse = await fetch(`${baseUrl}/api/auth/me/avatar`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: oversized,
    });
    const oversizedResult = await oversizedResponse.json();
    assert.equal(oversizedResponse.status, 413);
    assert.match(oversizedResult.message, /5 MB/);
  } finally {
    originalConfig.forEach(([name, value]) => {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    });
  }
});

test('TEST 11: Forgot password sends reset token, resets password, invalidates token & old sessions', async () => {
  await api('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Eve Recovery',
      email: 'eve@example.com',
      password: 'OldPassword123',
      agreeTerms: true,
    },
  });
  const otp = extractOtpFromEmail(sentEmails[0]);
  const verified = await api('/api/auth/verify-otp', {
    method: 'POST',
    body: { email: 'eve@example.com', otp },
  });
  const oldRefreshCookie = verified.cookie;

  const forgot = await api('/api/auth/forgot-password', {
    method: 'POST',
    body: { email: 'eve@example.com' },
  });
  assert.equal(forgot.res.status, 200);
  assert.equal(sentEmails.length, 2);

  const resetToken = extractResetTokenFromEmail(sentEmails[1]);
  assert.ok(resetToken);

  const reset = await api(`/api/auth/reset-password/${resetToken}`, {
    method: 'POST',
    body: {
      password: 'NewPassword456',
      confirmPassword: 'NewPassword456',
    },
  });
  assert.equal(reset.res.status, 200);

  // Token cannot be reused
  const reuseToken = await api(`/api/auth/reset-password/${resetToken}`, {
    method: 'POST',
    body: {
      password: 'AnotherPassword789',
      confirmPassword: 'AnotherPassword789',
    },
  });
  assert.equal(reuseToken.res.status, 400);

  // Prior refresh token invalidated
  const oldSession = await api('/api/auth/refresh', {
    method: 'POST',
    cookie: oldRefreshCookie,
  });
  assert.equal(oldSession.res.status, 401);

  // Old password rejected, new password accepted
  const oldPassLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'eve@example.com', password: 'OldPassword123' },
  });
  assert.equal(oldPassLogin.res.status, 401);

  const newPassLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'eve@example.com', password: 'NewPassword456' },
  });
  assert.equal(newPassLogin.res.status, 200);
});

test('TEST 12: Google OAuth unconfigured guard & MongoDB Google user upsert', async () => {
  const unconfigured = await api('/api/auth/google', {
    headers: { Accept: 'application/json' },
  });
  assert.equal(unconfigured.res.status, 503);

  const created = await upsertGoogleUser({
    googleId: 'google-sub-12345',
    email: 'grace.oauth@gmail.com',
    name: 'Grace OAuth',
    avatarUrl: 'https://example.com/avatar.png',
  });
  assert.equal(created.isVerified, true);
  assert.equal(created.status, 'active');
  assert.equal(created.googleId, 'google-sub-12345');

  const linked = await upsertGoogleUser({
    googleId: 'google-sub-12345',
    email: 'grace.oauth@gmail.com',
    name: 'Grace OAuth',
  });
  assert.equal(linked._id.toString(), created._id.toString());
});

test('Rate limiter middleware blocks requests over limit', async () => {
  const express = require('express');
  const prevDisable = process.env.DISABLE_RATE_LIMIT;
  process.env.DISABLE_RATE_LIMIT = 'false';

  const miniApp = express();
  const limiter = createRateLimiter({ windowMs: 60000, max: 2, message: 'Rate limited' });
  miniApp.post('/limited', limiter, (_req, res) => res.json({ ok: true }));

  const miniServer = http.createServer(miniApp);
  await new Promise((resolve) => miniServer.listen(0, '127.0.0.1', resolve));
  const port = miniServer.address().port;

  try {
    const r1 = await fetch(`http://127.0.0.1:${port}/limited`, { method: 'POST' });
    const r2 = await fetch(`http://127.0.0.1:${port}/limited`, { method: 'POST' });
    const r3 = await fetch(`http://127.0.0.1:${port}/limited`, { method: 'POST' });
    assert.equal(r1.status, 200);
    assert.equal(r2.status, 200);
    assert.equal(r3.status, 429);
  } finally {
    process.env.DISABLE_RATE_LIMIT = prevDisable;
    await new Promise((resolve) => miniServer.close(resolve));
  }
});
