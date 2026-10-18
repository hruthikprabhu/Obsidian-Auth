const jwt = require('jsonwebtoken');
const { serializeAccount } = require('../utils/accountSerializer');
const { findAccountById, getAccountModelName } = require('../utils/accountLookup');
const { findActiveSession, pruneActiveSessions } = require('../services/sessionService');

const authMiddleware = async (req, res, next) => {
  const token = req.cookies?.token;

  if (!token) {
    return res.status(401).json({
      success: false,
      message: 'Unauthorized: token missing',
    });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET, {
      issuer: 'obsidian-auth',
      audience: 'obsidian-auth-client',
    });
    const selectFields =
      'name fullName username email role managerId isActive isBlocked createdAt passwordChangedAt profileImage +activeSessions';
    const user = await findAccountById(decoded.role, decoded.id, selectFields);

    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Unauthorized: user no longer exists',
      });
    }

    if (user.isBlocked) {
      return res.status(403).json({
        success: false,
        message: 'Account is blocked due to multiple failed login attempts',
      });
    }

    if (user.passwordChangedAt && decoded.iat) {
      const issuedAtMs = decoded.iat * 1000;
      if (issuedAtMs < user.passwordChangedAt.getTime()) {
        return res.status(401).json({
          success: false,
          message: 'Unauthorized: session expired. Please log in again.',
        });
      }
    }

    if (decoded.sid) {
      user.activeSessions = pruneActiveSessions(user);
      const activeSession = findActiveSession(user, decoded.sid);

      if (!activeSession) {
        return res.status(401).json({
          success: false,
          message: 'Unauthorized: session expired. Please log in again.',
        });
      }

      activeSession.lastSeenAt = new Date();
      await user.save({ validateBeforeSave: false });
    }

    const serializedAccount = serializeAccount(user);
    const accountModel = decoded.model || getAccountModelName(user);

    req.user = {
      id: String(user._id),
      _id: user._id,
      name: user.name || user.fullName || user.username || user.email || '',
      fullName: user.fullName || '',
      username: user.username || '',
      email: user.email || '',
      role: user.role || decoded.role,
      managerId: user.managerId || null,
      isActive: user.isActive !== false,
      isBlocked: Boolean(user.isBlocked),
      createdAt: user.createdAt || null,
      userModel: accountModel,
      profileImage: serializedAccount?.profileImage || null,
      profileImageUrl: serializedAccount?.profileImageUrl || '',
      sessionId: decoded.sid || '',
    };
    return next();
  } catch (error) {
    return res.status(401).json({
      success: false,
      message: 'Unauthorized: invalid or expired token',
    });
  }
};

module.exports = authMiddleware;

