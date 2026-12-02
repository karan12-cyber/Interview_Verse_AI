const AppError = require('../utils/AppError');

function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);

  let statusCode = error.statusCode || 500;
  let code = error.code || 'INTERNAL_SERVER_ERROR';
  let message = error.message || 'An unexpected error occurred.';
  let details = error.details;

  if (error.name === 'ValidationError') {
    statusCode = 422;
    code = 'VALIDATION_ERROR';
    details = Object.values(error.errors).map((item) => ({ field: item.path, message: item.message }));
    message = 'Some submitted values are invalid.';
  } else if (error.name === 'CastError') {
    statusCode = 400;
    code = 'INVALID_IDENTIFIER';
    message = 'A requested identifier is invalid.';
  } else if (error.code === 11000) {
    statusCode = 409;
    code = 'DUPLICATE_RECORD';
    message = 'A record with those details already exists.';
  } else if (error.type === 'entity.parse.failed') {
    statusCode = 400;
    code = 'INVALID_JSON';
    message = 'Request body must contain valid JSON.';
  } else if (error.type === 'entity.too.large') {
    statusCode = 413;
    code = 'PAYLOAD_TOO_LARGE';
    message = 'Request body is too large.';
  } else if (!(error instanceof AppError) && statusCode === 500) {
    message = 'An unexpected error occurred.';
    details = undefined;
  }

  const errorBody = { code, message };
  if (details) errorBody.details = details;
  return res.status(statusCode).json({ success: false, error: errorBody });
}

module.exports = errorHandler;
