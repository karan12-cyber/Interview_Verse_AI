const jwt = require('jsonwebtoken');
const User = require('../models/User');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');

const PROFILE_FIELDS = 'name email role targetRole avatarUrl education experienceLevel location bio isActive';

const authenticateStudent = asyncHandler(async (req, res, next) => {
  const authorization = req.get('authorization') || '';
  const tokenMatch = authorization.match(/^Bearer\s+(.+)$/i);
  if (!tokenMatch) {
    throw new AppError(401, 'A valid bearer token is required.', 'UNAUTHENTICATED');
  }
  if (!process.env.JWT_SECRET) {
    throw new AppError(503, 'Authentication is not configured on this server.', 'AUTH_NOT_CONFIGURED');
  }

  let payload;
  try {
    payload = jwt.verify(tokenMatch[1], process.env.JWT_SECRET);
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
