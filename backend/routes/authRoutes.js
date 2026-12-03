const express = require('express');
const multer = require('multer');
const { passport, isGoogleOAuthConfigured } = require('../config/passport');
const authController = require('../controllers/authController');
const { protect } = require('../middleware/authMiddleware');
const {
  loginLimiter,
  registerLimiter,
  otpLimiter,
  passwordResetLimiter,
} = require('../middleware/rateLimitMiddleware');

const router = express.Router();
const AVATAR_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const avatarUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter(_req, file, callback) {
    if (!AVATAR_MIME_TYPES.has(file.mimetype)) {
      return callback(new Error('Choose a JPG, PNG, or WEBP image.'));
    }
    return callback(null, true);
  },
});

function parseAvatarUpload(req, res, next) {
  avatarUpload.single('avatar')(req, res, (error) => {
    if (!error) return next();
    const tooLarge = error.code === 'LIMIT_FILE_SIZE';
    return res.status(tooLarge ? 413 : 400).json({
      success: false,
      message: tooLarge ? 'Profile photos must be 5 MB or smaller.' : error.message,
    });
  });
}

function getFrontendUrl() {
  return (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/+$/, '');
}

router.post('/register', registerLimiter, authController.register);
router.post('/verify-otp', otpLimiter, authController.verifyOtp);
router.post('/resend-otp', otpLimiter, authController.resendOtp);
router.post('/login', loginLimiter, authController.login);
router.post('/refresh', authController.refreshToken);
router.post('/logout', authController.logout);
router.get('/me', protect, authController.getMe);
router.put('/me/profile', protect, authController.updateProfile);
router.post('/me/avatar', protect, parseAvatarUpload, authController.uploadAvatar);
router.delete('/me/avatar', protect, authController.removeAvatar);
router.post('/forgot-password', passwordResetLimiter, authController.forgotPassword);
router.post('/reset-password/:token', passwordResetLimiter, authController.resetPassword);

router.get('/google', (req, res, next) => {
  if (!isGoogleOAuthConfigured()) {
    const wantsJson = req.accepts(['html', 'json']) === 'json';
    if (wantsJson) {
      return res.status(503).json({
        success: false,
        message: 'Google OAuth is not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in backend/.env.',
      });
    }
    return res.redirect(
      `${getFrontendUrl()}/login?error=${encodeURIComponent('Google OAuth is not configured on the server yet.')}`
    );
  }

  return passport.authenticate('google', {
    scope: ['profile', 'email'],
    session: false,
  })(req, res, next);
});

router.get('/google/callback', (req, res, next) => {
  if (!isGoogleOAuthConfigured()) {
    return res.redirect(
      `${getFrontendUrl()}/login?error=${encodeURIComponent('Google OAuth is not configured on the server.')}`
    );
  }

  return passport.authenticate('google', { session: false }, (err, user) => {
    if (err || !user) {
      const msg = (err && err.message) || 'Google authentication failed.';
      return res.redirect(`${getFrontendUrl()}/login?error=${encodeURIComponent(msg)}`);
    }
    req.user = user;
    return authController.googleCallbackSuccess(req, res);
  })(req, res, next);
});

module.exports = router;
