const SKIP_KEYS = new Set([
  'password',
  'currentPassword',
  'newPassword',
  'confirmPassword',
  'token',
  'csrfToken',
]);

const stripDangerousMarkup = (value) =>
  String(value || '')
    .replace(/\0/g, '')
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<\/?[^>]+>/g, '')
    .trim();

const sanitizeValue = (value, keyName) => {
  if (typeof value === 'string') {
    return SKIP_KEYS.has(String(keyName || '')) ? value : stripDangerousMarkup(value);
  }

  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item, keyName));
  }

  if (value && typeof value === 'object') {
    Object.keys(value).forEach((key) => {
      value[key] = sanitizeValue(value[key], key);
    });
  }

  return value;
};

const sanitizeRequest = (req, res, next) => {
  if (req.body && typeof req.body === 'object') {
    sanitizeValue(req.body);
  }

  if (req.query && typeof req.query === 'object') {
    sanitizeValue(req.query);
  }

  if (req.params && typeof req.params === 'object') {
    sanitizeValue(req.params);
  }

  return next();
};

module.exports = sanitizeRequest;
