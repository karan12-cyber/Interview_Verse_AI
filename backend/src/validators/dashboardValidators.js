const AppError = require('../utils/AppError');
const { cleanText } = require('../utils/sanitize');

const PROFILE_LIMITS = {
  name: 100,
  targetRole: 100,
  education: 160,
  experienceLevel: 20,
  location: 120,
  bio: 500,
};
const EXPERIENCE_LEVELS = new Set(['', 'entry', 'mid', 'senior']);

function validateProfileUpdate(body = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) body = {};
  const fields = Object.keys(body);
  if (!fields.length) {
    throw new AppError(422, 'Provide at least one profile field to update.', 'VALIDATION_ERROR', []);
  }

  const errors = [];
  const update = {};
  for (const field of fields) {
    if (!Object.prototype.hasOwnProperty.call(PROFILE_LIMITS, field)) {
      errors.push({ field, message: 'This field cannot be changed through the profile endpoint.' });
      continue;
    }
    if (typeof body[field] !== 'string') {
      errors.push({ field, message: 'This field must be text.' });
      continue;
    }
    if (body[field].length > PROFILE_LIMITS[field]) {
      errors.push({ field, message: 'This field must be ' + PROFILE_LIMITS[field] + ' characters or fewer.' });
      continue;
    }
    const value = cleanText(body[field], PROFILE_LIMITS[field]);
    if (field === 'name' && !value) errors.push({ field, message: 'Name cannot be empty.' });
    if (field === 'experienceLevel' && !EXPERIENCE_LEVELS.has(value)) {
      errors.push({ field, message: 'Choose entry, mid, or senior.' });
    }
    update[field] = value;
  }

  if (errors.length) {
    throw new AppError(422, 'Please correct the submitted profile fields.', 'VALIDATION_ERROR', errors);
  }
  return update;
}

function validateResumeRecord(body = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) body = {};
  const fileName = cleanText(body.fileName, 255);
  const score = body.score;
  const errors = [];
  if (!fileName) errors.push({ field: 'fileName', message: 'File name is required.' });
  if (typeof body.fileName === 'string' && body.fileName.length > 255) errors.push({ field: 'fileName', message: 'File name must be 255 characters or fewer.' });
  if (typeof score !== 'number' || !Number.isFinite(score) || score < 0 || score > 100) {
    errors.push({ field: 'score', message: 'Score must be a number between 0 and 100.' });
  }
  if (errors.length) {
    throw new AppError(422, 'Please correct the submitted resume details.', 'VALIDATION_ERROR', errors);
  }
  return { fileName, score, status: 'completed', scoreSource: 'local_rule_based' };
}

module.exports = { validateProfileUpdate, validateResumeRecord };
