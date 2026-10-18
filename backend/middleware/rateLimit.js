const stores = new Map();

const createRateLimiter = ({
  key = 'default',
  windowMs = 15 * 60 * 1000,
  max = 10,
  message = 'Too many requests. Please try again later.',
  keyGenerator,
} = {}) => {
  return (req, res, next) => {
    const storeKey = `${key}:${req.ip}:${typeof keyGenerator === 'function' ? keyGenerator(req) : ''}`;
    const now = Date.now();
    const record = stores.get(storeKey);

    if (!record || now - record.windowStart > windowMs) {
      stores.set(storeKey, { windowStart: now, count: 1 });
      return next();
    }

    if (record.count >= max) {
      return res.status(429).json({
        success: false,
        message,
      });
    }

    record.count += 1;
    return next();
  };
};

module.exports = {
  createRateLimiter,
};
