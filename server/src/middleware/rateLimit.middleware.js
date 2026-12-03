import rateLimit from 'express-rate-limit';

const isTestEnv = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);

function createLimiter({ windowMs, max, message }) {
  return rateLimit({
    windowMs,
    max: isTestEnv ? 10000 : max,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => {
      return res.status(429).json({
        success: false,
        error: {
          code: 'RATE_LIMITED',
          message,
          details: [],
        },
      });
    },
  });
}

export const authLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: 'Too many authentication attempts, please try again later',
});

export const sensitiveLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 60,
  message: 'Too many requests for this action, please slow down',
});

export const apiLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 500,
  message: 'Too many requests, please try again later',
});
