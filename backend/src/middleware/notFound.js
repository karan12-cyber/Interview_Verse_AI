function notFound(req, res) {
  return res.status(404).json({
    success: false,
    error: { code: 'NOT_FOUND', message: 'The requested API endpoint was not found.' },
  });
}

module.exports = notFound;
