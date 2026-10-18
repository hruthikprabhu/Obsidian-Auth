const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const { hashValue, parseDurationToMs } = require('../utils/security');

const AUTH_COOKIE_NAME = 'token';

const getAuthCookieOptions = () => ({
  httpOnly: true,
  sameSite: 'strict',
  secure: process.env.NODE_ENV === 'production',
  path: '/',
  maxAge: parseDurationToMs(process.env.JWT_EXPIRE, 24 * 60 * 60 * 1000),
  priority: 'high',
});

const getClearCookieOptions = () => ({
  httpOnly: true,
  sameSite: 'strict',
  secure: process.env.NODE_ENV === 'production',
  path: '/',
  priority: 'high',
});

const pruneActiveSessions = (account) => {
  const now = Date.now();
  const sessions = Array.isArray(account.activeSessions) ? account.activeSessions : [];

  return sessions.filter((session) => {
    if (!session) {
      return false;
    }

    if (session.revokedAt) {
      return false;
    }

    const expiresAt = session.expiresAt ? new Date(session.expiresAt).getTime() : 0;
    return expiresAt > now;
  });
};

const buildAuthToken = ({ account, accountModel, sessionId }) =>
  jwt.sign(
    {
      id: account._id,
      role: account.role,
      model: accountModel,
      sid: sessionId,
    },
    process.env.JWT_SECRET,
    {
      expiresIn: process.env.JWT_EXPIRE,
      issuer: 'obsidian-auth',
      audience: 'obsidian-auth-client',
    }
  );

const issueAuthenticatedSession = async ({
  account,
  accountModel,
  deviceContext,
  trustedDeviceId = null,
  res,
}) => {
  const sessionId = crypto.randomBytes(24).toString('hex');
  const expiresAt = new Date(Date.now() + getAuthCookieOptions().maxAge);
  const sessionRecord = {
    sidHash: hashValue(sessionId),
    createdAt: new Date(),
    expiresAt,
    lastSeenAt: new Date(),
    ipAddress: deviceContext?.ipAddress || '',
    userAgent: deviceContext?.userAgent || '',
    deviceFingerprint: deviceContext?.deviceFingerprint || '',
    trustedDeviceId,
  };

  account.activeSessions = pruneActiveSessions(account);
  account.activeSessions.push(sessionRecord);
  account.activeSessions = account.activeSessions.slice(-10);
  await account.save({ validateBeforeSave: false });

  const token = buildAuthToken({
    account,
    accountModel,
    sessionId,
  });

  res.cookie(AUTH_COOKIE_NAME, token, getAuthCookieOptions());
  return {
    token,
    sessionId,
    sessionRecord,
  };
};

const findActiveSession = (account, sessionId) => {
  if (!account || !sessionId) {
    return null;
  }

  const sidHash = hashValue(sessionId);
  const sessions = Array.isArray(account.activeSessions) ? account.activeSessions : [];
  return sessions.find((session) => session?.sidHash === sidHash && !session.revokedAt) || null;
};

const invalidateSession = async (account, sessionId) => {
  if (!account || !sessionId || !Array.isArray(account.activeSessions)) {
    return false;
  }

  const sidHash = hashValue(sessionId);
  const initialLength = account.activeSessions.length;
  account.activeSessions = account.activeSessions.filter((session) => session?.sidHash !== sidHash);

  if (account.activeSessions.length === initialLength) {
    return false;
  }

  await account.save({ validateBeforeSave: false });
  return true;
};

const invalidateAllSessions = async (account) => {
  if (!account) {
    return;
  }

  account.activeSessions = [];
  await account.save({ validateBeforeSave: false });
};

const clearAuthCookie = (res) => {
  res.clearCookie(AUTH_COOKIE_NAME, getClearCookieOptions());
};

module.exports = {
  AUTH_COOKIE_NAME,
  clearAuthCookie,
  findActiveSession,
  getAuthCookieOptions,
  getClearCookieOptions,
  invalidateAllSessions,
  invalidateSession,
  issueAuthenticatedSession,
  pruneActiveSessions,
};
