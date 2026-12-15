const rateLimit = require('express-rate-limit');

function createRateLimiter({ windowMs, max }) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    handler(req, res) {
      return res.status(429).json({
        success: false,
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many requests. Please wait before trying again.',
        },
        requestId: res.locals.requestId,
      });
    },
  });
}

const formRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 15,
});

const applicationRateLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  max: 10,
});

const statusRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
});

const loginRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
});

const passwordResetRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
});

module.exports = {
  createRateLimiter,
  formRateLimiter,
  applicationRateLimiter,
  statusRateLimiter,
  loginRateLimiter,
  passwordResetRateLimiter,
};
