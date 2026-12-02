const AppError = require('./AppError');

function getPagination(query, options = {}) {
  const defaultLimit = options.defaultLimit || 20;
  const maxLimit = options.maxLimit || 100;
  const page = query.page === undefined ? 1 : Number(query.page);
  const limit = query.limit === undefined ? defaultLimit : Number(query.limit);

  if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > maxLimit) {
    throw new AppError(422, 'Page must be a positive integer and limit must be between 1 and ' + maxLimit + '.', 'VALIDATION_ERROR');
  }

  return { page, limit, skip: (page - 1) * limit };
}

function getSort(query, fields, defaultBy = 'date') {
  const sortBy = query.sortBy === undefined ? defaultBy : query.sortBy;
  const directionValue = query.sortOrder === undefined ? 'desc' : String(query.sortOrder).toLowerCase();
  if (!Object.prototype.hasOwnProperty.call(fields, sortBy) || !['asc', 'desc'].includes(directionValue)) {
    throw new AppError(422, 'Invalid sorting options.', 'VALIDATION_ERROR');
  }

  return { [fields[sortBy]]: directionValue === 'asc' ? 1 : -1, _id: -1 };
}

module.exports = { getPagination, getSort };
