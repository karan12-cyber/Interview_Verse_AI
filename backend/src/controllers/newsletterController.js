const NewsletterSubscriber = require('../models/NewsletterSubscriber');
const AppError = require('../utils/AppError');
const { validateEmailBody } = require('../validators/publicValidators');

async function subscribe(req, res) {
  const email = validateEmailBody(req.body);
  const existing = await NewsletterSubscriber.findOne({ email }).select('_id').lean();
  if (existing) {
    throw new AppError(409, 'This email is already subscribed.', 'ALREADY_SUBSCRIBED');
  }

  try {
    await NewsletterSubscriber.create({ email });
  } catch (error) {
    if (error.code === 11000) {
      throw new AppError(409, 'This email is already subscribed.', 'ALREADY_SUBSCRIBED');
    }
    throw error;
  }

  return res.status(201).json({
    success: true,
    message: 'You are now subscribed to InterviewVerse updates.',
    data: { subscribed: true },
  });
}

module.exports = { subscribe };
