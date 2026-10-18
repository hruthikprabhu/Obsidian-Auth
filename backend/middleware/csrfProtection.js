const crypto = require('crypto');

const CSRF_COOKIE_NAME = 'csrfToken';
const CSRF_HEADER_NAME = 'x-csrf-token';

const getCookieOptions = () => ({
  httpOnly: true,
  sameSite: 'strict',
  secure: process.env.NODE_ENV === 'production',
  path: '/',
  maxAge: 2 * 60 * 60 * 1000,
});

const issueCsrfToken = (req, res) => {
  const existingToken = String(req.cookies?.[CSRF_COOKIE_NAME] || '').trim();
  const token = existingToken || crypto.randomBytes(24).toString('hex');

  res.cookie(CSRF_COOKIE_NAME, token, getCookieOptions());
  return token;
};

const csrfProtection = (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    return next();
  }

  const cookieToken = String(req.cookies?.[CSRF_COOKIE_NAME] || '').trim();
  const headerToken = String(req.headers[CSRF_HEADER_NAME] || '').trim();

  if (!cookieToken || !headerToken || cookieToken !== headerToken) {
    return res.status(403).json({
      success: false,
      message: 'CSRF validation failed',
    });
  }

  return next();
};

module.exports = {
  CSRF_COOKIE_NAME,
  CSRF_HEADER_NAME,
  csrfProtection,
  issueCsrfToken,
};
