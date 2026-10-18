const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const OTPVerification = require('../models/OTPVerification');
const TrustedDevice = require('../models/TrustedDevice');
const AppError = require('../utils/appError');
const { getAccountDisplayName } = require('../utils/accountLookup');
const { getDeviceContext, hasSignificantIpChange, upsertIpHistory } = require('../utils/device');
const { hashValue } = require('../utils/security');

const TRUSTED_DEVICE_COOKIE_NAME = 'trustedDevice';
const PENDING_AUTH_COOKIE_NAME = 'pendingAuth';
const TRUSTED_DEVICE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const OTP_TTL_MS = 5 * 60 * 1000;
const MAX_OTP_ATTEMPTS = Math.min(Math.max(Number(process.env.OTP_MAX_ATTEMPTS) || 5, 3), 10);

const getCookieOptions = (maxAge) => ({
  httpOnly: true,
  sameSite: 'strict',
  secure: process.env.NODE_ENV === 'production',
  path: '/',
  maxAge,
  priority: 'high',
});

const getClearCookieOptions = () => ({
  httpOnly: true,
  sameSite: 'strict',
  secure: process.env.NODE_ENV === 'production',
  path: '/',
  priority: 'high',
});

const createJwt = (payload, expiresIn) =>
  jwt.sign(payload, process.env.JWT_SECRET, {
    expiresIn,
    issuer: 'obsidian-auth',
    audience: 'obsidian-auth-client',
  });

const verifyJwt = (token) =>
  jwt.verify(token, process.env.JWT_SECRET, {
    issuer: 'obsidian-auth',
    audience: 'obsidian-auth-client',
  });

const clearPendingAuthCookie = (res) => {
  res.clearCookie(PENDING_AUTH_COOKIE_NAME, getClearCookieOptions());
};

const clearTrustedDeviceCookie = (res) => {
  res.clearCookie(TRUSTED_DEVICE_COOKIE_NAME, getClearCookieOptions());
};

const createOtpCode = () => String(crypto.randomInt(0, 1000000)).padStart(6, '0');

const createObservedDeviceRecord = async ({
  account,
  accountModel,
  deviceContext,
  trusted = false,
  tokenHash = '',
  expiresAt = new Date(Date.now() + TRUSTED_DEVICE_TTL_MS),
}) => {
  const now = new Date();
  const existingDevice = await TrustedDevice.findOne({
    userId: account._id,
    userModel: accountModel,
    deviceFingerprint: deviceContext.deviceFingerprint,
  }).select('+deviceToken');

  const payload = {
    userId: account._id,
    userModel: accountModel,
    role: account.role,
    deviceFingerprint: deviceContext.deviceFingerprint,
    deviceToken: tokenHash || existingDevice?.deviceToken || hashValue(crypto.randomBytes(24).toString('hex')),
    browser: deviceContext.browser,
    os: deviceContext.os,
    deviceName: deviceContext.deviceName,
    deviceType: deviceContext.deviceType,
    userAgent: deviceContext.userAgent,
    ipAddress: deviceContext.ipAddress,
    ipHistory: upsertIpHistory(existingDevice?.ipHistory, deviceContext.ipAddress),
    trusted,
    firstLogin: existingDevice?.firstLogin || now,
    lastLogin: now,
    lastActiveAt: now,
    revokedAt: trusted ? null : existingDevice?.revokedAt || null,
    expiresAt,
    suspiciousLoginCount: existingDevice?.suspiciousLoginCount || 0,
  };

  return TrustedDevice.findOneAndUpdate(
    {
      userId: account._id,
      userModel: accountModel,
      deviceFingerprint: deviceContext.deviceFingerprint,
    },
    payload,
    {
      upsert: true,
      new: true,
      runValidators: true,
    }
  ).select('+deviceToken');
};

const rememberTrustedDevice = async ({
  account,
  accountModel,
  deviceContext,
  res,
}) => {
  const tokenId = crypto.randomBytes(24).toString('hex');
  const tokenHash = hashValue(tokenId);
  const expiresAt = new Date(Date.now() + TRUSTED_DEVICE_TTL_MS);

  const trustedDevice = await createObservedDeviceRecord({
    account,
    accountModel,
    deviceContext,
    trusted: true,
    tokenHash,
    expiresAt,
  });

  const token = createJwt(
    {
      purpose: 'trusted-device',
      deviceId: trustedDevice._id,
      tokenId,
      accountId: String(account._id),
      accountModel,
      role: account.role,
      fingerprint: deviceContext.deviceFingerprint,
    },
    Math.floor(TRUSTED_DEVICE_TTL_MS / 1000)
  );

  res.cookie(
    TRUSTED_DEVICE_COOKIE_NAME,
    token,
    getCookieOptions(TRUSTED_DEVICE_TTL_MS)
  );

  return trustedDevice;
};

const markSuspiciousDeviceAttempt = async (deviceId) => {
  if (!deviceId) {
    return;
  }

  await TrustedDevice.findByIdAndUpdate(deviceId, {
    $inc: { suspiciousLoginCount: 1 },
    $set: { lastActiveAt: new Date() },
  });
};

const validateTrustedDevice = async ({
  req,
  account,
  accountModel,
}) => {
  const deviceContext = getDeviceContext(req);
  const deviceToken = req.cookies?.[TRUSTED_DEVICE_COOKIE_NAME];

  if (!deviceToken) {
    return {
      deviceContext,
      reason: 'missing-device-token',
      trusted: false,
      trustedDevice: null,
    };
  }

  try {
    const decoded = verifyJwt(deviceToken);
    if (decoded.purpose !== 'trusted-device') {
      throw new AppError('Invalid trusted device token', 401);
    }

    if (
      String(decoded.accountId) !== String(account._id) ||
      decoded.accountModel !== accountModel ||
      decoded.fingerprint !== deviceContext.deviceFingerprint
    ) {
      return {
        deviceContext,
        reason: 'fingerprint-mismatch',
        trusted: false,
        trustedDevice: null,
      };
    }

    const trustedDevice = await TrustedDevice.findOne({
      _id: decoded.deviceId,
      userId: account._id,
      userModel: accountModel,
      trusted: true,
      expiresAt: { $gt: new Date() },
    }).select('+deviceToken');

    if (!trustedDevice) {
      return {
        deviceContext,
        reason: 'device-record-missing',
        trusted: false,
        trustedDevice: null,
      };
    }

    if (trustedDevice.deviceToken !== hashValue(decoded.tokenId)) {
      await markSuspiciousDeviceAttempt(trustedDevice._id);
      return {
        deviceContext,
        reason: 'device-token-mismatch',
        trusted: false,
        trustedDevice: null,
      };
    }

    const recentIp = trustedDevice.ipHistory?.[0]?.ipAddress || trustedDevice.ipAddress;
    if (hasSignificantIpChange(recentIp, deviceContext.ipAddress)) {
      await markSuspiciousDeviceAttempt(trustedDevice._id);
      return {
        deviceContext,
        reason: 'ip-changed',
        trusted: false,
        trustedDevice,
      };
    }

    trustedDevice.browser = deviceContext.browser;
    trustedDevice.os = deviceContext.os;
    trustedDevice.deviceName = deviceContext.deviceName;
    trustedDevice.deviceType = deviceContext.deviceType;
    trustedDevice.userAgent = deviceContext.userAgent;
    trustedDevice.ipAddress = deviceContext.ipAddress;
    trustedDevice.ipHistory = upsertIpHistory(trustedDevice.ipHistory, deviceContext.ipAddress);
    trustedDevice.lastLogin = new Date();
    trustedDevice.lastActiveAt = new Date();
    trustedDevice.expiresAt = new Date(Date.now() + TRUSTED_DEVICE_TTL_MS);
    trustedDevice.revokedAt = null;
    await trustedDevice.save({ validateBeforeSave: false });

    return {
      deviceContext,
      reason: 'trusted',
      trusted: true,
      trustedDevice,
    };
  } catch (error) {
    return {
      deviceContext,
      reason: 'invalid-device-token',
      trusted: false,
      trustedDevice: null,
    };
  }
};

const createOtpChallenge = async ({
  account,
  accountModel,
  deviceContext,
  rememberRequested = false,
  res,
}) => {
  await OTPVerification.deleteMany({
    userId: account._id,
    userModel: accountModel,
  });

  const otpCode = createOtpCode();
  const expiresAt = new Date(Date.now() + OTP_TTL_MS);
  const verification = await OTPVerification.create({
    userId: account._id,
    userModel: accountModel,
    role: account.role,
    hashedOtp: hashValue(otpCode),
    createdAt: new Date(),
    expiresAt,
    attempts: 0,
    ipAddress: deviceContext.ipAddress,
    deviceFingerprint: deviceContext.deviceFingerprint,
    browser: deviceContext.browser,
    os: deviceContext.os,
    deviceName: deviceContext.deviceName,
    deviceType: deviceContext.deviceType,
    userAgent: deviceContext.userAgent,
    rememberRequested,
  });

  const pendingToken = createJwt(
    {
      purpose: 'otp-login',
      otpId: verification._id,
      accountId: String(account._id),
      accountModel,
      role: account.role,
      fingerprint: deviceContext.deviceFingerprint,
      rememberRequested,
    },
    Math.floor(OTP_TTL_MS / 1000)
  );

  res.cookie(PENDING_AUTH_COOKIE_NAME, pendingToken, getCookieOptions(OTP_TTL_MS));

  await createObservedDeviceRecord({
    account,
    accountModel,
    deviceContext,
    trusted: false,
    expiresAt: new Date(Date.now() + TRUSTED_DEVICE_TTL_MS),
  });

  return {
    accountLabel: getAccountDisplayName(account),
    expiresAt,
    otpCode,
    verification,
  };
};

const getPendingAuthState = (req) => {
  const token = req.cookies?.[PENDING_AUTH_COOKIE_NAME];
  if (!token) {
    throw new AppError('OTP verification is not in progress. Please sign in again.', 401);
  }

  const decoded = verifyJwt(token);
  if (decoded.purpose !== 'otp-login') {
    throw new AppError('OTP verification is not valid for this session.', 401);
  }

  return decoded;
};

const verifyOtpChallenge = async (req, otpCode) => {
  const pendingState = getPendingAuthState(req);
  const verification = await OTPVerification.findOne({
    _id: pendingState.otpId,
    userId: pendingState.accountId,
    userModel: pendingState.accountModel,
    expiresAt: { $gt: new Date() },
  }).select('+hashedOtp');

  if (!verification) {
    throw new AppError('OTP expired or invalid. Please sign in again.', 401);
  }

  const deviceContext = getDeviceContext(req);
  if (pendingState.fingerprint !== deviceContext.deviceFingerprint) {
    clearPendingAuthCookie(req.res);
    await OTPVerification.findByIdAndDelete(verification._id);
    throw new AppError('Device fingerprint mismatch. Please sign in again.', 401);
  }

  if (verification.attempts >= MAX_OTP_ATTEMPTS) {
    clearPendingAuthCookie(req.res);
    await OTPVerification.findByIdAndDelete(verification._id);
    throw new AppError('Maximum OTP attempts exceeded. Please sign in again.', 429);
  }

  if (verification.hashedOtp !== hashValue(otpCode)) {
    verification.attempts += 1;
    await verification.save({ validateBeforeSave: false });
    throw new AppError('The OTP code is incorrect.', 401);
  }

  await OTPVerification.findByIdAndDelete(verification._id);
  clearPendingAuthCookie(req.res);

  return {
    deviceContext,
    pendingState,
    rememberRequested: pendingState.rememberRequested || verification.rememberRequested,
  };
};

const resendOtpChallenge = async ({
  req,
  res,
  account,
  accountModel,
}) => {
  const deviceContext = getDeviceContext(req);

  return createOtpChallenge({
    account,
    accountModel,
    deviceContext,
    rememberRequested: false,
    res,
  });
};

const listTrustedDevicesForAccount = async ({ account, accountModel }) =>
  TrustedDevice.find({
    userId: account._id,
    userModel: accountModel,
    trusted: true,
  })
    .sort({ lastActiveAt: -1 })
    .lean();

const revokeTrustedDevice = async ({
  account,
  accountModel,
  deviceId,
}) => {
  const trustedDevice = await TrustedDevice.findOne({
    _id: deviceId,
    userId: account._id,
    userModel: accountModel,
  });

  if (!trustedDevice) {
    throw new AppError('Trusted device not found.', 404);
  }

  trustedDevice.trusted = false;
  trustedDevice.revokedAt = new Date();
  trustedDevice.expiresAt = new Date();
  trustedDevice.deviceToken = hashValue(crypto.randomBytes(32).toString('hex'));
  await trustedDevice.save({ validateBeforeSave: false });

  return trustedDevice;
};

module.exports = {
  MAX_OTP_ATTEMPTS,
  OTP_TTL_MS,
  PENDING_AUTH_COOKIE_NAME,
  TRUSTED_DEVICE_COOKIE_NAME,
  TRUSTED_DEVICE_TTL_MS,
  clearPendingAuthCookie,
  clearTrustedDeviceCookie,
  createObservedDeviceRecord,
  createOtpChallenge,
  getDeviceContext,
  getPendingAuthState,
  listTrustedDevicesForAccount,
  rememberTrustedDevice,
  resendOtpChallenge,
  revokeTrustedDevice,
  validateTrustedDevice,
  verifyOtpChallenge,
};
