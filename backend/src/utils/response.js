function sendSuccess(res, data, message = 'Request completed.') {
  return res.json({ success: true, message, data });
}

module.exports = { sendSuccess };
