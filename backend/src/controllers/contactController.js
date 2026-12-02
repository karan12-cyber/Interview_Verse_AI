const Contact = require('../models/Contact');
const { validateContactBody } = require('../validators/publicValidators');

async function submitContact(req, res) {
  const values = validateContactBody(req.body);
  await Contact.create(values);
  return res.status(201).json({
    success: true,
    message: 'Your message has been received.',
    data: { received: true },
  });
}

module.exports = { submitContact };
