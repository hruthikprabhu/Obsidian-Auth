const crypto = require('crypto');

const PASSWORD_RESET_TTL_MINUTES = Math.min(
  Math.max(Number(process.env.PASSWORD_RESET_TTL_MINUTES) || 15, 5),
  120
);

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const stripTags = (value) => String(value || '').replace(/<[^>]*>/g, '');

const collapseWhitespace = (value) => String(value || '').replace(/\s+/g, ' ').trim();

const sanitizeText = (value, maxLength = 200) =>
  collapseWhitespace(stripTags(String(value || '').slice(0, maxLength)));

const sanitizeIdentifier = (value) => sanitizeText(value, 120);

const normalizeEmail = (value) =>
  sanitizeText(value, 254)
    .toLowerCase()
    .replace(/\s+/g, '');

const validateEmail = (email) => EMAIL_PATTERN.test(normalizeEmail(email));

const validatePasswordComplexity = (password) => {
  const value = String(password || '');

  if (value.length < 8) {
    return { valid: false, message: 'Password must be at least 8 characters' };
  }

  const hasUpperCase = /[A-Z]/.test(value);
  const hasLowerCase = /[a-z]/.test(value);
  const hasNumbers = /\d/.test(value);
  const hasSpecialChar = /[!@#$%^&*(),.?":{}|<>]/.test(value);
  const complexityScore = [hasUpperCase, hasLowerCase, hasNumbers, hasSpecialChar].filter(Boolean).length;

  if (complexityScore < 3) {
    return {
      valid: false,
      message: 'Password must contain at least 3 of: uppercase, lowercase, numbers, special characters',
    };
  }

  return { valid: true };
};

const escapeRegExp = (value) => String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const createRandomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('hex');

const hashValue = (value) =>
  crypto.createHash('sha256').update(String(value || '')).digest('hex');

const createPasswordResetToken = () => {
  const token = createRandomToken(32);
  return {
    token,
    tokenHash: hashValue(token),
    expiresAt: new Date(Date.now() + PASSWORD_RESET_TTL_MINUTES * 60 * 1000),
  };
};

const parseDurationToMs = (value, fallbackMs = 24 * 60 * 60 * 1000) => {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value * 1000;
  }

  const normalized = String(value || '').trim();
  const match = normalized.match(/^(\d+)([smhd])$/i);
  if (!match) {
    return fallbackMs;
  }

  const amount = Number(match[1]);
  const unit = match[2].toLowerCase();
  const multipliers = {
    s: 1000,
    m: 60 * 1000,
    h: 60 * 60 * 1000,
    d: 24 * 60 * 60 * 1000,
  };

  return amount * (multipliers[unit] || fallbackMs);
};

module.exports = {
  PASSWORD_RESET_TTL_MINUTES,
  createPasswordResetToken,
  escapeRegExp,
  hashValue,
  normalizeEmail,
  parseDurationToMs,
  sanitizeIdentifier,
  sanitizeText,
  validateEmail,
  validatePasswordComplexity,
};
