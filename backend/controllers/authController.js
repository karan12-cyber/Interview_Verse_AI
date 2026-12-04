const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const emailService = require('../services/emailService');
const cloudinaryService = require('../services/cloudinaryService');
const {
  REFRESH_COOKIE_NAME,
  hashValue,
  generateAccessToken,
  generateRefreshToken,
  verifyRefreshToken,
  setRefreshCookie,
  clearRefreshCookie,
} = require('../services/tokenService');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OTP_EXPIRY_MS = 5 * 60 * 1000; // 5 minutes
const RESEND_COOLDOWN_MS = 30 * 1000; // 30 seconds
const MAX_OTP_ATTEMPTS = 5;
const RESET_EXPIRY_MS = 15 * 60 * 1000; // 15 minutes
const BCRYPT_ROUNDS = 12;
const PROFILE_FIELD_LIMITS = {
  name: 100,
  targetRole: 100,
  education: 160,
  experienceLevel: 20,
  location: 120,
  bio: 500,
};
const EXPERIENCE_LEVELS = new Set(['', 'entry', 'mid', 'senior']);

function isDatabaseUnavailable(error) {
  const name = String(error && error.name || '').toLowerCase();
  const code = String(error && error.code || '').toLowerCase();
  const message = String(error && error.message || '').toLowerCase();
  return (
    name.includes('mongoserverselection') ||
    name.includes('mongonetwork') ||
    code === 'econnrefused' ||
    code === 'enotfound' ||
    code === 'eai_again' ||
    /server selection timed out|buffering timed out|querysrv|topology.*closed/.test(message)
  );
}

function sendDatabaseUnavailable(res, error) {
  if (!isDatabaseUnavailable(error)) return false;
  res.status(503).json({
    success: false,
    message: 'The authentication database is unreachable. Check MongoDB Atlas cluster status, DNS/network access, and the Atlas IP access list, then retry.',
  });
  return true;
}

function getFrontendUrl() {
  return (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/+$/, '');
}

function generateSixDigitOtp() {
  return crypto.randomInt(100000, 1000000).toString();
}

function isDevelopmentOtpMode() {
  return process.env.NODE_ENV === 'development' && process.env.SHOW_OTP_ON_PAGE === 'true';
}

function withDevelopmentOtp(response, otp) {
  // This makes local UI testing possible without weakening production responses.
  return isDevelopmentOtpMode()
    ? { ...response, developmentOtp: otp }
    : response;
}

function pruneRefreshTokens(tokens = []) {
  const now = Date.now();
  return tokens.filter((entry) => entry.expiresAt && entry.expiresAt.getTime() > now).slice(-4);
}

async function issueSession(user, res, rememberMe = false) {
  const accessToken = generateAccessToken(user);
  const { token: refreshToken, expiresAt } = generateRefreshToken(user, rememberMe);

  user.refreshTokens = [
    ...pruneRefreshTokens(user.refreshTokens),
    { tokenHash: hashValue(refreshToken), expiresAt },
  ];
  await user.save();

  setRefreshCookie(res, refreshToken, expiresAt);
  return { accessToken, refreshToken };
}

/**
 * POST /api/auth/register
 */
async function register(req, res) {
  try {
    const rawName = typeof req.body.name === 'string' ? req.body.name.trim() : '';
    const rawEmail = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const targetRole =
      typeof req.body.targetRole === 'string' && req.body.targetRole.trim()
        ? req.body.targetRole.trim()
        : 'Full Stack Developer';
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const confirmPassword = req.body.confirmPassword;
    const agreeTerms = req.body.agreeTerms;

    if (!rawName || rawName.length < 2 || rawName.length > 100) {
      return res.status(400).json({
        success: false,
        message: 'Full name must be between 2 and 100 characters.',
      });
    }

    if (!rawEmail || !EMAIL_REGEX.test(rawEmail)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid email address.',
      });
    }

    if (!password || password.length < 6 || password.length > 128) {
      return res.status(400).json({
        success: false,
        message: 'Password must be between 6 and 128 characters long.',
      });
    }

    if (confirmPassword !== undefined && password !== confirmPassword) {
      return res.status(400).json({
        success: false,
        message: 'Passwords do not match.',
      });
    }

    if (agreeTerms !== true) {
      return res.status(400).json({
        success: false,
        message: 'You must agree to the Terms of Service to continue.',
      });
    }

    const existingUser = await User.findOne({ email: rawEmail });
    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: 'An account with this email address already exists.',
      });
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    const otp = generateSixDigitOtp();

    const user = await User.create({
      name: rawName,
      email: rawEmail,
      targetRole,
      passwordHash,
      isVerified: false,
      status: 'pending',
      otpCode: hashValue(otp),
      otpExpires: new Date(Date.now() + OTP_EXPIRY_MS),
      otpAttempts: 0,
      otpLastSentAt: new Date(),
    });

    if (!isDevelopmentOtpMode()) {
      try {
        await emailService.sendOtpEmail({
          to: user.email,
          name: user.name,
          otp,
        });
      } catch (emailErr) {
        // Roll back unverified record if email delivery fails so duplicate check doesn't lock out the email.
        await User.deleteOne({ _id: user._id });
        const status = emailErr.code === 'EMAIL_NOT_CONFIGURED' ? 503 : 502;
        return res.status(status).json({
          success: false,
          message:
            emailErr.code === 'EMAIL_NOT_CONFIGURED'
              ? emailErr.message
              : 'Unable to send verification email. Please check email server configuration and try again.',
        });
      }
    }

    return res.status(201).json(withDevelopmentOtp({
      success: true,
      requireOtp: true,
      message: isDevelopmentOtpMode()
        ? 'Development OTP is ready for verification.'
        : `A 6-digit verification code has been sent to ${user.email}.`,
      email: user.email,
    }, otp));
  } catch (err) {
    if (err && err.code === 11000) {
      return res.status(409).json({
        success: false,
        message: 'An account with this email address already exists.',
      });
    }
    if (sendDatabaseUnavailable(res, err)) return;
    return res.status(500).json({
      success: false,
      message: 'Registration failed due to a server error.',
    });
  }
}

/**
 * POST /api/auth/verify-otp
 */
async function verifyOtp(req, res) {
  try {
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const otp = typeof req.body.otp === 'string' ? req.body.otp.trim() : '';

    if (!email || !EMAIL_REGEX.test(email)) {
      return res.status(400).json({
        success: false,
        message: 'A valid email address is required.',
      });
    }

    if (!/^\d{6}$/.test(otp)) {
      return res.status(400).json({
        success: false,
        message: 'Please enter a valid 6-digit numerical OTP code.',
      });
    }

    const user = await User.findOne({ email }).select('+otpCode +otpExpires +otpAttempts +refreshTokens');
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'No account found with this email address.',
      });
    }

    if (user.isVerified && user.status === 'active') {
      return res.status(400).json({
        success: false,
        message: 'Account is already verified. Please sign in.',
      });
    }

    if (!user.otpCode || !user.otpExpires) {
      return res.status(400).json({
        success: false,
        message: 'No active verification code found. Please request a new code.',
      });
    }

    if (Date.now() > user.otpExpires.getTime()) {
      user.otpCode = null;
      user.otpExpires = null;
      user.otpAttempts = 0;
      await user.save();
      return res.status(400).json({
        success: false,
        message: 'Verification code has expired. Please request a new code.',
      });
    }

    if (user.otpAttempts >= MAX_OTP_ATTEMPTS) {
      user.otpCode = null;
      user.otpExpires = null;
      await user.save();
      return res.status(429).json({
        success: false,
        message: 'Too many invalid OTP attempts. Please request a new verification code.',
      });
    }

    const candidateHash = Buffer.from(hashValue(otp), 'utf8');
    const storedHash = Buffer.from(user.otpCode, 'utf8');
    const isMatch =
      candidateHash.length === storedHash.length && crypto.timingSafeEqual(candidateHash, storedHash);

    if (!isMatch) {
      user.otpAttempts += 1;
      const attemptsRemaining = Math.max(0, MAX_OTP_ATTEMPTS - user.otpAttempts);
      if (attemptsRemaining === 0) {
        user.otpCode = null;
        user.otpExpires = null;
      }
      await user.save();

      return res.status(attemptsRemaining === 0 ? 429 : 400).json({
        success: false,
        message:
          attemptsRemaining === 0
            ? 'Too many invalid OTP attempts. Please request a new verification code.'
            : `Invalid verification code. ${attemptsRemaining} attempt(s) remaining.`,
      });
    }

    user.isVerified = true;
    user.status = 'active';
    user.otpCode = null;
    user.otpExpires = null;
    user.otpAttempts = 0;

    const { accessToken } = await issueSession(user, res, true);

    return res.status(200).json({
      success: true,
      message: 'Account verified successfully!',
      token: accessToken,
      user: user.toSafeObject(),
    });
  } catch (err) {
    if (err && /JWT_SECRET is not configured/i.test(err.message || '')) {
      return res.status(503).json({
        success: false,
        message: 'Authentication is not configured on this server. Set JWT_SECRET and JWT_REFRESH_SECRET in backend/.env, then restart the backend.',
      });
    }
    if (sendDatabaseUnavailable(res, err)) return;
    return res.status(500).json({
      success: false,
      message: 'OTP verification failed due to a server error.',
    });
  }
}

/**
 * POST /api/auth/resend-otp
 */
async function resendOtp(req, res) {
  try {
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';

    if (!email || !EMAIL_REGEX.test(email)) {
      return res.status(400).json({
        success: false,
        message: 'A valid email address is required.',
      });
    }

    const user = await User.findOne({ email }).select('+otpCode +otpExpires +otpAttempts +otpLastSentAt');
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'No account found with this email address.',
      });
    }

    if (user.isVerified && user.status === 'active') {
      return res.status(400).json({
        success: false,
        message: 'This account is already verified. Please sign in.',
      });
    }

    if (user.otpLastSentAt) {
      const elapsed = Date.now() - user.otpLastSentAt.getTime();
      if (elapsed < RESEND_COOLDOWN_MS) {
        const retryAfter = Math.ceil((RESEND_COOLDOWN_MS - elapsed) / 1000);
        return res.status(429).json({
          success: false,
          retryAfter,
          message: `Please wait ${retryAfter} seconds before requesting another verification code.`,
        });
      }
    }

    const otp = generateSixDigitOtp();
    const previousOtp = {
      otpCode: user.otpCode,
      otpExpires: user.otpExpires,
      otpAttempts: user.otpAttempts,
      otpLastSentAt: user.otpLastSentAt,
    };

    user.otpCode = hashValue(otp);
    user.otpExpires = new Date(Date.now() + OTP_EXPIRY_MS);
    user.otpAttempts = 0;
    user.otpLastSentAt = new Date();
    await user.save();

    if (!isDevelopmentOtpMode()) {
      try {
        await emailService.sendOtpEmail({
          to: user.email,
          name: user.name,
          otp,
        });
      } catch (emailErr) {
        // Do not leave a user with a code they were never sent.
        Object.assign(user, previousOtp);
        await user.save();
        throw emailErr;
      }
    }

    return res.status(200).json(withDevelopmentOtp({
      success: true,
      message: isDevelopmentOtpMode()
        ? 'A new development OTP is ready for verification.'
        : `A new 6-digit verification code has been sent to ${user.email}.`,
    }, otp));
  } catch (err) {
    if (sendDatabaseUnavailable(res, err)) return;
    const status = err.code === 'EMAIL_NOT_CONFIGURED' ? 503 : 500;
    return res.status(status).json({
      success: false,
      message:
        err.code === 'EMAIL_NOT_CONFIGURED'
          ? err.message
          : 'Failed to resend verification code.',
    });
  }
}

/**
 * POST /api/auth/login
 */
async function login(req, res) {
  try {
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const rememberMe = Boolean(req.body.rememberMe);

    if (!email || !EMAIL_REGEX.test(email)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid email address.',
      });
    }

    if (!password) {
      return res.status(400).json({
        success: false,
        message: 'Password is required.',
      });
    }

    const user = await User.findOne({ email }).select('+passwordHash +refreshTokens');
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password.',
      });
    }

    if (!user.passwordHash) {
      return res.status(401).json({
        success: false,
        message: 'This account uses Google Sign-In. Please continue with Google or reset your password.',
      });
    }

    const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password.',
      });
    }

    if (user.status === 'suspended') {
      return res.status(403).json({
        success: false,
        message: 'Your account has been suspended. Please contact support.',
      });
    }

    if (!user.isVerified || user.status !== 'active') {
      return res.status(403).json({
        success: false,
        requireOtp: true,
        email: user.email,
        message: 'Please verify your email address with the OTP sent to your inbox before signing in.',
      });
    }

    const { accessToken } = await issueSession(user, res, rememberMe);

    return res.status(200).json({
      success: true,
      token: accessToken,
      user: user.toSafeObject(),
    });
  } catch (err) {
    if (sendDatabaseUnavailable(res, err)) return;
    return res.status(500).json({
      success: false,
      message: 'Login failed due to a server error.',
    });
  }
}

/**
 * POST /api/auth/refresh
 */
async function refreshToken(req, res) {
  try {
    const incomingToken =
      (req.cookies && req.cookies[REFRESH_COOKIE_NAME]) ||
      (req.body && req.body.refreshToken);

    if (!incomingToken) {
      return res.status(401).json({
        success: false,
        message: 'Refresh token is missing.',
      });
    }

    const payload = verifyRefreshToken(incomingToken);
    const user = await User.findById(payload.sub).select('+refreshTokens');
    if (!user || !user.isVerified || user.status !== 'active') {
      clearRefreshCookie(res);
      return res.status(401).json({
        success: false,
        message: 'Invalid refresh session.',
      });
    }

    const incomingHash = hashValue(incomingToken);
    const now = Date.now();
    const matched = user.refreshTokens.find(
      (item) => item.tokenHash === incomingHash && item.expiresAt.getTime() > now
    );

    if (!matched) {
      clearRefreshCookie(res);
      return res.status(401).json({
        success: false,
        message: 'Refresh token has been revoked or expired.',
      });
    }

    // Rotate refresh token
    user.refreshTokens = user.refreshTokens.filter((item) => item.tokenHash !== incomingHash);
    const { accessToken } = await issueSession(user, res, Boolean(payload.rememberMe));

    return res.status(200).json({
      success: true,
      token: accessToken,
      user: user.toSafeObject(),
    });
  } catch (err) {
    if (sendDatabaseUnavailable(res, err)) return;
    clearRefreshCookie(res);
    return res.status(401).json({
      success: false,
      message: 'Invalid or expired refresh token.',
    });
  }
}

/**
 * POST /api/auth/logout
 */
async function logout(req, res) {
  try {
    const incomingToken =
      (req.cookies && req.cookies[REFRESH_COOKIE_NAME]) ||
      (req.body && req.body.refreshToken);

    if (incomingToken) {
      try {
        const payload = verifyRefreshToken(incomingToken);
        const tokenHash = hashValue(incomingToken);
        await User.updateOne(
          { _id: payload.sub },
          { $pull: { refreshTokens: { tokenHash } } }
        );
      } catch {
        // Ignore invalid/expired token during logout, still clear cookie
      }
    }

    clearRefreshCookie(res);
    return res.status(200).json({
      success: true,
      message: 'Logged out successfully.',
    });
  } catch (err) {
    clearRefreshCookie(res);
    return res.status(500).json({
      success: false,
      message: 'Logout failed.',
    });
  }
}

/**
 * GET /api/auth/me
 */
async function getMe(req, res) {
  return res.status(200).json({
    success: true,
    user: req.user.toSafeObject(),
  });
}

function validateProfileUpdate(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Provide valid profile information to update.' };
  }

  const fields = Object.keys(body);
  if (!fields.length) {
    return { error: 'Provide at least one profile field to update.' };
  }

  const update = {};
  for (const field of fields) {
    if (!Object.prototype.hasOwnProperty.call(PROFILE_FIELD_LIMITS, field)) {
      return { error: `${field} cannot be changed through profile settings.` };
    }

    const value = body[field];
    if (typeof value !== 'string') {
      return { error: `${field} must be text.` };
    }

    const cleaned = value.trim();
    if (cleaned.length > PROFILE_FIELD_LIMITS[field]) {
      return { error: `${field} must be ${PROFILE_FIELD_LIMITS[field]} characters or fewer.` };
    }
    if (field === 'name' && cleaned.length < 2) {
      return { error: 'Full name must be at least 2 characters long.' };
    }
    if (field === 'experienceLevel' && !EXPERIENCE_LEVELS.has(cleaned)) {
      return { error: 'Choose entry, mid, or senior for experience level.' };
    }
    update[field] = cleaned;
  }

  return { update };
}

async function updateProfile(req, res) {
  const { update, error } = validateProfileUpdate(req.body);
  if (error) {
    return res.status(422).json({ success: false, message: error });
  }

  const user = await User.findByIdAndUpdate(req.user._id, { $set: update }, {
    returnDocument: 'after',
    runValidators: true,
  });
  if (!user) {
    return res.status(404).json({ success: false, message: 'Your account profile could not be found.' });
  }

  return res.status(200).json({
    success: true,
    user: user.toSafeObject(),
    message: 'Your profile has been updated.',
  });
}

function isSupportedImage(file) {
  const buffer = file.buffer;
  if (file.mimetype === 'image/jpeg') {
    return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (file.mimetype === 'image/png') {
    return buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  }
  if (file.mimetype === 'image/webp') {
    return buffer.length >= 12 &&
      buffer.toString('ascii', 0, 4) === 'RIFF' &&
      buffer.toString('ascii', 8, 12) === 'WEBP';
  }
  return false;
}

async function uploadAvatar(req, res) {
  if (!req.file) {
    return res.status(400).json({ success: false, message: 'Choose a JPG, PNG, or WEBP photo to upload.' });
  }
  if (!isSupportedImage(req.file)) {
    return res.status(400).json({ success: false, message: 'The selected file is not a valid JPG, PNG, or WEBP image.' });
  }
  if (!cloudinaryService.isConfigured()) {
    return res.status(503).json({
      success: false,
      message: 'Profile photo uploads are not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET in backend/.env.',
    });
  }

  const user = await User.findById(req.user._id).select('+avatarPublicId');
  if (!user) {
    return res.status(404).json({ success: false, message: 'Your account profile could not be found.' });
  }

  let uploaded;
  const previousPublicId = user.avatarPublicId;
  try {
    uploaded = await cloudinaryService.uploadAvatar(req.file.buffer);
    user.avatarUrl = uploaded.secure_url;
    user.avatarPublicId = uploaded.public_id;
    await user.save();
  } catch (error) {
    if (uploaded) {
      try {
        await cloudinaryService.deleteAvatar(uploaded.public_id);
      } catch (cleanupError) {
        console.warn('[profile] Could not clean up an unlinked Cloudinary upload:', cleanupError.message);
      }
    }
    if (error.code === 'CLOUDINARY_NOT_CONFIGURED') {
      return res.status(503).json({ success: false, message: error.message });
    }
    console.error('[profile] Profile photo upload failed:', error.message);
    return res.status(502).json({
      success: false,
      message: 'The profile photo could not be uploaded or saved. Please try again.',
    });
  }

  if (previousPublicId && previousPublicId !== uploaded.public_id) {
    try {
      await cloudinaryService.deleteAvatar(previousPublicId);
    } catch (error) {
      console.warn('[profile] Could not remove the previous Cloudinary profile photo:', error.message);
    }
  }

  return res.status(200).json({
    success: true,
    user: user.toSafeObject(),
    message: 'Profile photo updated.',
  });
}

async function removeAvatar(req, res) {
  const user = await User.findById(req.user._id).select('+avatarPublicId');
  if (!user) {
    return res.status(404).json({ success: false, message: 'Your account profile could not be found.' });
  }

  const previousPublicId = user.avatarPublicId;
  user.avatarUrl = null;
  user.avatarPublicId = null;
  await user.save();

  if (previousPublicId) {
    try {
      await cloudinaryService.deleteAvatar(previousPublicId);
    } catch (error) {
      console.warn('[profile] Could not remove the Cloudinary profile photo:', error.message);
    }
  }

  return res.status(200).json({
    success: true,
    user: user.toSafeObject(),
    message: 'Profile photo removed.',
  });
}

/**
 * POST /api/auth/forgot-password
 */
async function forgotPassword(req, res) {
  try {
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';

    if (!email || !EMAIL_REGEX.test(email)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid registered email address.',
      });
    }

    if (!emailService.isEmailConfigured()) {
      return res.status(503).json({
        success: false,
        message: 'Email service is not configured. Set EMAIL_USER and EMAIL_PASSWORD in backend/.env.',
      });
    }

    const user = await User.findOne({ email }).select('+resetPasswordToken +resetPasswordExpires');
    if (user && user.status !== 'suspended') {
      const rawToken = crypto.randomBytes(32).toString('hex');
      user.resetPasswordToken = hashValue(rawToken);
      user.resetPasswordExpires = new Date(Date.now() + RESET_EXPIRY_MS);
      await user.save();

      const resetUrl = `${getFrontendUrl()}/reset-password/${rawToken}`;
      try {
        await emailService.sendPasswordResetEmail({
          to: user.email,
          name: user.name,
          resetUrl,
        });
      } catch (emailErr) {
        user.resetPasswordToken = null;
        user.resetPasswordExpires = null;
        await user.save();
        return res.status(502).json({
          success: false,
          message: 'Unable to send password reset email. Please try again later.',
        });
      }
    }

    return res.status(200).json({
      success: true,
      message: 'If an account with that email exists, password reset instructions have been sent.',
    });
  } catch (err) {
    if (sendDatabaseUnavailable(res, err)) return;
    return res.status(500).json({
      success: false,
      message: 'Failed to process password reset request.',
    });
  }
}

/**
 * POST /api/auth/reset-password/:token
 */
async function resetPassword(req, res) {
  try {
    const rawToken = (req.params.token || req.body.token || '').trim();
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const confirmPassword = req.body.confirmPassword;

    if (!rawToken) {
      return res.status(400).json({
        success: false,
        message: 'Password reset token is required.',
      });
    }

    if (!password || password.length < 6 || password.length > 128) {
      return res.status(400).json({
        success: false,
        message: 'New password must be between 6 and 128 characters long.',
      });
    }

    if (confirmPassword !== undefined && password !== confirmPassword) {
      return res.status(400).json({
        success: false,
        message: 'Passwords do not match.',
      });
    }

    const tokenHash = hashValue(rawToken);
    const user = await User.findOne({
      resetPasswordToken: tokenHash,
      resetPasswordExpires: { $gt: new Date() },
    }).select('+passwordHash +resetPasswordToken +resetPasswordExpires +refreshTokens');

    if (!user) {
      return res.status(400).json({
        success: false,
        message: 'Password reset link is invalid or has expired.',
      });
    }

    user.passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    user.resetPasswordToken = null;
    user.resetPasswordExpires = null;
    // Invalidate all active refresh sessions after password change
    user.refreshTokens = [];
    await user.save();

    clearRefreshCookie(res);

    return res.status(200).json({
      success: true,
      message: 'Your password has been reset successfully. You can now sign in.',
    });
  } catch (err) {
    if (sendDatabaseUnavailable(res, err)) return;
    return res.status(500).json({
      success: false,
      message: 'Failed to reset password.',
    });
  }
}

/**
 * Google OAuth success handler after Passport authenticates user.
 */
async function googleCallbackSuccess(req, res) {
  try {
    if (!req.user) {
      return res.redirect(
        `${getFrontendUrl()}/login?error=${encodeURIComponent('Google authentication failed.')}`
      );
    }

    const user = await User.findById(req.user._id).select('+refreshTokens');
    const { accessToken } = await issueSession(user, res, true);

    return res.redirect(
      `${getFrontendUrl()}/login#oauth=google&token=${encodeURIComponent(accessToken)}`
    );
  } catch (err) {
    return res.redirect(
      `${getFrontendUrl()}/login?error=${encodeURIComponent('Unable to complete Google sign-in.')}`
    );
  }
}

module.exports = {
  register,
  verifyOtp,
  resendOtp,
  login,
  refreshToken,
  logout,
  getMe,
  updateProfile,
  uploadAvatar,
  removeAvatar,
  forgotPassword,
  resetPassword,
  googleCallbackSuccess,
};
