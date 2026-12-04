const jwt = require('jsonwebtoken');
const User = require('../models/User');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { getJwtSecret } = require('../../services/tokenService');

const PROFILE_FIELDS = 'name email role targetRole avatarUrl education experienceLevel location bio isActive';

const authenticateStudent = asyncHandler(async (req, res, next) => {
  const authorization = req.get('authorization') || '';
  const tokenMatch = authorization.match(/^Bearer\s+(.+)$/i);
  if (!tokenMatch) {
    throw new AppError(401, 'A valid bearer token is required.', 'UNAUTHENTICATED');
  }
  let jwtSecret;
  try {
    jwtSecret = getJwtSecret();
  } catch (error) {
    if (/JWT_SECRET is not configured/i.test(error.message || '')) {
      throw new AppError(503, 'Authentication is not configured on this server. Set JWT_SECRET in the backend environment and restart the API.', 'AUTH_NOT_CONFIGURED');
    }
    throw error;
  }

  let payload;
  try {
    payload = jwt.verify(tokenMatch[1], jwtSecret);
  } catch {
    throw new AppError(401, 'The authentication token is invalid or expired.', 'UNAUTHENTICATED');
  }

  const userId = payload.sub || payload.userId || payload.id || payload._id;
  if (!userId) {
    throw new AppError(401, 'The authentication token does not identify a user.', 'UNAUTHENTICATED');
  }

  let user;
  try {
    user = await User.findById(userId).select(PROFILE_FIELDS).lean();
  } catch {
    throw new AppError(401, 'The authentication token is invalid or expired.', 'UNAUTHENTICATED');
  }

  if (!user || user.isActive === false) {
    throw new AppError(401, 'This account is unavailable.', 'UNAUTHENTICATED');
  }
  if (user.role !== 'student') {
    throw new AppError(403, 'This endpoint is available to student accounts only.', 'FORBIDDEN');
  }

  req.user = user;
  return next();
});

module.exports = authenticateStudent;
