const express = require('express');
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
