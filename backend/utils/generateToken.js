const jwt = require('jsonwebtoken');

const generateToken = (user, options = {}) => {
  const payload = {
    id: user._id,
    role: user.role,
  };

  if (options.accountModel) {
    payload.model = options.accountModel;
  }

  if (options.sessionId) {
    payload.sid = options.sessionId;
  }

  return jwt.sign(
    payload,
    process.env.JWT_SECRET,
    {
      expiresIn: process.env.JWT_EXPIRE,
      issuer: 'obsidian-auth',
      audience: 'obsidian-auth-client',
    }
  );
};

module.exports = generateToken;

