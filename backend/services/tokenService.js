const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const ACCESS_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '15m';
const REFRESH_COOKIE_NAME = 'iv_refresh_token';
const allowDevelopmentSecrets =
  process.env.NODE_ENV === 'development' && process.env.SHOW_OTP_ON_PAGE === 'true';
const developmentAccessSecret = allowDevelopmentSecrets ? crypto.randomBytes(64).toString('hex') : null;
const developmentRefreshSecret = allowDevelopmentSecrets ? crypto.randomBytes(64).toString('hex') : null;

function getJwtSecret() {
  if (process.env.JWT_SECRET) {
    return process.env.JWT_SECRET;
  }
  if (developmentAccessSecret) {
    return developmentAccessSecret;
  }
  if (!process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET is not configured in environment variables.');
  }
}

function getRefreshSecret() {
  return process.env.JWT_REFRESH_SECRET || developmentRefreshSecret || getJwtSecret();
}

/**
 * Hash a token or OTP value with SHA-256 for safe storage.
 */
function hashValue(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

/**
 * Generate short-lived JWT access token.
 */
function generateAccessToken(user) {
  return jwt.sign(
    {
      sub: user._id.toString(),
      role: user.role,
      type: 'access',
    },
    getJwtSecret(),
    { expiresIn: ACCESS_EXPIRES_IN }
  );
}

/**
 * Generate long-lived JWT refresh token.
 */
function generateRefreshToken(user, rememberMe = false) {
  const expiresIn = rememberMe ? '30d' : process.env.JWT_REFRESH_EXPIRES_IN || '7d';
  const jti = crypto.randomUUID();
  const token = jwt.sign(
    {
      sub: user._id.toString(),
      jti,
      rememberMe: Boolean(rememberMe),
      type: 'refresh',
    },
    getRefreshSecret(),
    { expiresIn }
  );

  const decoded = jwt.decode(token);
  const expiresAt = decoded && decoded.exp ? new Date(decoded.exp * 1000) : new Date(Date.now() + 7 * 86400000);

  return { token, expiresAt };
}

function verifyAccessToken(token) {
  const payload = jwt.verify(token, getJwtSecret());
  if (payload.type !== 'access') {
    throw new Error('Invalid access token type.');
  }
  return payload;
}

function verifyRefreshToken(token) {
  const payload = jwt.verify(token, getRefreshSecret());
  if (payload.type !== 'refresh') {
    throw new Error('Invalid refresh token type.');
  }
  return payload;
}

/**
 * Attach refresh token as an HttpOnly cookie.
 */
function setRefreshCookie(res, token, expiresAt) {
  const isProd = process.env.NODE_ENV === 'production';
  res.cookie(REFRESH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
    expires: expiresAt,
    path: '/api/auth',
  });
}

function clearRefreshCookie(res) {
  const isProd = process.env.NODE_ENV === 'production';
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
    path: '/api/auth',
  });
}

module.exports = {
  REFRESH_COOKIE_NAME,
  getJwtSecret,
  hashValue,
  generateAccessToken,
  generateRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
  setRefreshCookie,
  clearRefreshCookie,
};
