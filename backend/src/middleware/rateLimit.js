const AppError = require('../utils/AppError');

function createRateLimit({ windowMs = 15 * 60 * 1000, max = 10 } = {}) {
  const requests = new Map();

  return function rateLimit(req, res, next) {
    const now = Date.now();
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    let entry = requests.get(key);

    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      requests.set(key, entry);
    }

    entry.count += 1;
    if (entry.count > max) {
      return next(new AppError(429, 'Too many submissions. Please try again later.', 'RATE_LIMITED'));
    }

    res.setHeader('RateLimit-Limit', String(max));
    res.setHeader('RateLimit-Remaining', String(Math.max(0, max - entry.count)));
    res.setHeader('RateLimit-Reset', String(Math.ceil(entry.resetAt / 1000)));

    if (requests.size > 1000) {
      for (const [requestKey, requestEntry] of requests) {
        if (requestEntry.resetAt <= now) requests.delete(requestKey);
      }
    }
    return next();
  };
}

module.exports = createRateLimit;
