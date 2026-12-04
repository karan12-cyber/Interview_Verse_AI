const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

process.env.JWT_SECRET = 'test_jwt_secret_for_redux_verification_only_32chars';
process.env.JWT_REFRESH_SECRET = 'test_refresh_secret_for_redux_verification_only';
process.env.FRONTEND_URL = 'http://localhost:5173';
process.env.DISABLE_RATE_LIMIT = 'true';
process.env.SHOW_OTP_ON_PAGE = 'false';

const { app } = require('../index');
const User = require('../models/User');
const emailService = require('../services/emailService');

function createStorage() {
  const map = new Map();
  return {
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      map.set(k, String(v));
    },
    removeItem(k) {
      map.delete(k);
    },
    clear() {
      map.clear();
    },
  };
}

let mongoServer;
let server;
let baseUrl;
const sentEmails = [];

test.before(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());

  emailService.setTransporter({
    async sendMail(mail) {
      sentEmails.push(mail);
      return { messageId: `redux-test-${sentEmails.length}@local` };
    },
  });

  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;

  globalThis.localStorage = createStorage();
  globalThis.sessionStorage = createStorage();
  globalThis.__TEST_API_URL__ = `${baseUrl}/api`;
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

test('TEST 15 & Redux Flow: authService + Redux store handle register, verifyOtp, login, refresh persistence, and logout', async () => {
  const authServiceMod = await import(
    pathToFileURL(path.resolve(__dirname, '../../frontend/src/services/authService.js')).href
  );
  const storeMod = await import(
    pathToFileURL(path.resolve(__dirname, '../../frontend/src/store/store.js')).href
  );
  const sliceMod = await import(
    pathToFileURL(path.resolve(__dirname, '../../frontend/src/store/authSlice.js')).href
  );

  const { authService } = authServiceMod;
  const { store } = storeMod;
  const { initializeAuth, loginUser, verifyOtpUser, logoutUser } = sliceMod;

  // Register via authService
  const regRes = await authService.register(
    'Redux Student',
    'redux.student@example.com',
    'Backend Developer',
    'SecretPass123',
    'SecretPass123',
    true
  );
  assert.equal(regRes.success, true);
  assert.equal(sentEmails.length, 1);
  const otp = sentEmails[0].text.match(/verification code is:\s*(\d{6})/)[1];

  // Verify OTP via Redux thunk
  await store.dispatch(verifyOtpUser({ email: 'redux.student@example.com', otp })).unwrap();
  let state = store.getState().auth;
  assert.equal(state.isAuthenticated, true);
  assert.equal(state.user.email, 'redux.student@example.com');
  assert.ok(globalThis.localStorage.getItem('iv_auth_token'));

  // Logout via Redux thunk
  await store.dispatch(logoutUser()).unwrap();
  state = store.getState().auth;
  assert.equal(state.isAuthenticated, false);
  assert.equal(state.user, null);
  assert.equal(state.token, null);
  assert.equal(globalThis.localStorage.getItem('iv_auth_token'), null);
  assert.equal(globalThis.localStorage.getItem('iv_auth_user'), null);
  assert.equal(globalThis.localStorage.getItem('iv_remember_me'), null);
  assert.equal(globalThis.sessionStorage.getItem('iv_auth_token'), null);
  assert.equal(globalThis.sessionStorage.getItem('iv_auth_user'), null);
  assert.equal(globalThis.sessionStorage.getItem('iv_remember_me'), null);

  // Simulate a browser reload after logout; the saved refresh session must not restore auth.
  await store.dispatch(initializeAuth()).unwrap();
  state = store.getState().auth;
  assert.equal(state.isInitialized, true);
  assert.equal(state.isAuthenticated, false);
  assert.equal(state.token, null);
  assert.equal(state.user, null);

  // Login via Redux thunk with rememberMe=true
  await store
    .dispatch(loginUser({ email: 'redux.student@example.com', password: 'SecretPass123', rememberMe: true }))
    .unwrap();
  state = store.getState().auth;
  assert.equal(state.isAuthenticated, true);
  assert.equal(state.user.name, 'Redux Student');

  // Simulate browser page refresh: initializeAuth validates stored token via /api/auth/me
  await store.dispatch(initializeAuth()).unwrap();
  state = store.getState().auth;
  assert.equal(state.isInitialized, true);
  assert.equal(state.isAuthenticated, true);
  assert.equal(state.user.email, 'redux.student@example.com');
});
