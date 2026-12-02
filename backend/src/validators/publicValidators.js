const AppError = require('../utils/AppError');
const { cleanEmail, cleanText } = require('../utils/sanitize');

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function validationError(errors) {
  if (errors.length) {
    throw new AppError(422, 'Please correct the submitted fields.', 'VALIDATION_ERROR', errors);
  }
}

function validateContactBody(body = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) body = {};
  const values = {
    name: cleanText(body.name, 100),
    email: cleanEmail(body.email),
    subject: cleanText(body.subject, 160),
    message: cleanText(body.message, 5000),
  };
  const errors = [];
  for (const field of ['name', 'email', 'subject', 'message']) {
    if (!values[field]) errors.push({ field, message: 'This field is required.' });
  }
  if (typeof body.name === 'string' && body.name.trim().length > 100) errors.push({ field: 'name', message: 'Name must be 100 characters or fewer.' });
  if (values.email && !EMAIL_PATTERN.test(values.email)) errors.push({ field: 'email', message: 'Enter a valid email address.' });
  if (typeof body.email === 'string' && body.email.trim().length > 254) errors.push({ field: 'email', message: 'Email must be 254 characters or fewer.' });
  if (typeof body.subject === 'string' && body.subject.trim().length > 160) errors.push({ field: 'subject', message: 'Subject must be 160 characters or fewer.' });
  if (typeof body.message === 'string' && body.message.trim().length > 5000) errors.push({ field: 'message', message: 'Message must be 5000 characters or fewer.' });
  validationError(errors);
  return values;
}

function validateEmailBody(body = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) body = {};
  const email = cleanEmail(body.email);
  const errors = [];
  if (!email) errors.push({ field: 'email', message: 'Email is required.' });
  else if (!EMAIL_PATTERN.test(email) || (typeof body.email === 'string' && body.email.trim().length > 254)) {
    errors.push({ field: 'email', message: 'Enter a valid email address.' });
  }
  validationError(errors);
  return email;
}

module.exports = { validateContactBody, validateEmailBody };
