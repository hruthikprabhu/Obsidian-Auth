const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Admin = require('../models/Admin');
const LoginActivity = require('../models/LoginActivity');
const { getClientIp, getLocationForIp } = require('../utils/ip');
const securityUtils = require('../utils/security');
const AppError = require('../utils/appError');
const { serializeAccount } = require('../utils/accountSerializer');
const {
  sendLoginOtpEmail,
  sendWelcomeEmail,
} = require('../utils/mailer');
const {
  findAccountById,
  findAccountByIdentifier,
  getAccountModelName,
} = require('../utils/accountLookup');
const { deleteStoredAsset, streamStoredAsset } = require('../services/storageService');
const { normalizeIncomingFiles, uploadValidatedFile } = require('../services/uploadService');
const {
  clearPendingAuthCookie,
  clearTrustedDeviceCookie,
  createOtpChallenge,
  createObservedDeviceRecord,
  getDeviceContext,
  listTrustedDevicesForAccount,
  rememberTrustedDevice,
  resendOtpChallenge,
  revokeTrustedDevice,
  validateTrustedDevice,
  verifyOtpChallenge,
  OTP_TTL_MS,
} = require('../services/deviceTrustService');
const {
  clearAuthCookie,
  invalidateAllSessions,
  invalidateSession,
  issueAuthenticatedSession,
} = require('../services/sessionService');
const {
  activatePlanForAccount,
  buildSubscriptionSummary,
  ensureBaseSubscriptionForAccount,
} = require('../services/subscriptionService');

const welcomeFeatureList = [
  {
    title: 'Enterprise Authentication',
    description:
      'Access the platform with protected JWT sessions, secure cookies, and validated role-based routing.',
  },
  {
    title: 'Live Security Visibility',
    description:
      'Monitor activity, protected files, and authentication health from the same operational workspace.',
  },
  {
    title: 'Recovery and Account Protection',
    description:
      'Use the built-in password reset and account safeguards designed for reliable secure access.',
  },
];

const sanitizeUser = (userDoc) => serializeAccount(userDoc);
const OTP_EXPIRY_MINUTES = Math.round(OTP_TTL_MS / (60 * 1000));
const escapeRegExp = securityUtils.escapeRegExp;

const buildProfileImagePayload = (storedAsset) => ({
  storageProvider: storedAsset.storageProvider,
  storageKey: storedAsset.storageKey,
  storageBucket: storedAsset.storageBucket,
  storageRegion: storedAsset.storageRegion,
  publicUrl: storedAsset.publicUrl,
  originalName: storedAsset.originalName,
  mimeType: storedAsset.mimeType,
  size: storedAsset.size,
  uploadedAt: new Date(),
  etag: storedAsset.etag,
});

const toPlainProfileImage = (profileImage) => {
  if (!profileImage) {
    return null;
  }

  if (typeof profileImage.toObject === 'function') {
    return profileImage.toObject();
  }

  return { ...profileImage };
};

const trackLoginActivity = async (req, payload) => {
  try {
    const deviceContext = payload.deviceContext || getDeviceContext(req);
    const usernameSeed =
      payload.user?.username ||
      payload.user?.name ||
      payload.user?.fullName ||
      payload.user?.email ||
      '';

    await LoginActivity.create({
      userId: payload.user?._id,
      role: payload.user?.role || payload.role || 'unknown',
      userModel: payload.accountModel || getAccountModelName(payload.user),
      name: payload.user?.name,
      email: payload.user?.email,
      username: usernameSeed
        ? String(usernameSeed).toLowerCase().replace(/\s+/g, '_')
        : undefined,
      identifier: payload.identifier,
      ipAddress: deviceContext.ipAddress,
      deviceInfo: [deviceContext.browser, deviceContext.os, deviceContext.deviceName]
        .filter(Boolean)
        .join(' | '),
      userAgent: deviceContext.userAgent,
      deviceName: deviceContext.deviceName,
      deviceType: deviceContext.deviceType,
      browser: deviceContext.browser,
      os: deviceContext.os,
      device: deviceContext.deviceName,
      activityType: 'login',
      requestPath: req.originalUrl,
      requestMethod: req.method,
      status: payload.status,
      loginStatus: payload.status,
      trustedDevice: Boolean(payload.trustedDevice),
      suspicious: Boolean(payload.suspicious),
      alertType: payload.alertType || '',
      loginAt: new Date(),
      timestamp: new Date(),
    });
  } catch (error) {
    console.error(`Login activity tracking failed: ${error.message}`);
  }
};

const register = async (req, res, next) => {
  try {
    const name = securityUtils.sanitizeText(req.body?.name, 80);
    const email = securityUtils.normalizeEmail(req.body?.email);
    const password = String(req.body?.password || '');
    const requestedPlanCode = String(req.body?.planCode || 'free-user').trim().toLowerCase();
    const requestedBillingCycle = String(req.body?.billingCycle || 'free').trim().toLowerCase();

    if (!name || !email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Name, email, and password are required',
      });
    }

    if (!securityUtils.validateEmail(email)) {
      return res.status(400).json({
        success: false,
        message: 'Enter a valid email address',
      });
    }

    const passwordValidation = securityUtils.validatePasswordComplexity(password);
    if (!passwordValidation.valid) {
      return res.status(400).json({
        success: false,
        message: passwordValidation.message,
      });
    }

    const existingAdmin = await Admin.findOne({ email });
    if (existingAdmin) {
      return res.status(400).json({
        success: false,
        message: 'This email belongs to an admin account and cannot be registered as a user',
      });
    }

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: 'User with this email already exists',
      });
    }

    const user = await User.create({
      name,
      email,
      password,
    });

    await ensureBaseSubscriptionForAccount({
      account: user,
      accountModel: 'User',
      source: 'signup',
    });

    let subscription = await buildSubscriptionSummary({
      account: user,
      accountModel: 'User',
    });

    if (requestedPlanCode && requestedPlanCode !== 'free-user' && requestedPlanCode !== 'free') {
      subscription = await activatePlanForAccount({
        account: user,
        accountModel: 'User',
        planCode: requestedPlanCode,
        billingCycle: ['monthly', 'yearly'].includes(requestedBillingCycle)
          ? requestedBillingCycle
          : 'monthly',
        source: 'signup',
        provider: 'internal',
        paymentMethod: 'internal',
      });
    }

    try {
      // Welcome email delivery is best-effort and should never block a successful registration.
      const mailResult = await sendWelcomeEmail(user, {
        req,
        actionLabel: 'Explore Dashboard',
        dashboardPath: '/user/dashboard.html',
        profilePath: '/user/dashboard.html',
        featureList: welcomeFeatureList,
      });

      const acceptedRecipients = Array.isArray(mailResult?.accepted) ? mailResult.accepted : [];
      if (!acceptedRecipients.includes(user.email)) {
        throw new Error('SMTP transport did not confirm delivery acceptance for the new account email.');
      }

      console.info(`Welcome email accepted for ${user.email} (${mailResult.messageId || 'no-message-id'})`);
    } catch (emailError) {
      console.error(`Welcome email delivery failed for ${user.email}: ${emailError.message}`, emailError);
    }

    return res.status(201).json({
      success: true,
      message: 'User registered successfully',
      user: sanitizeUser(user),
      subscription,
    });
  } catch (error) {
    return next(error);
  }
};

const login = async (req, res, next) => {
  try {
    const requestedRole = String(req.body?.loginType || '').trim().toLowerCase();
    const loginIdentifier = securityUtils.sanitizeIdentifier(
      req.body?.identifier || req.body?.email
    );
    const password = String(req.body?.password || '');
    const rememberRequested = req.body?.rememberDevice === true;
    const validRoles = ['admin', 'manager', 'user'];
    const deviceContext = getDeviceContext(req);

    if (!loginIdentifier || !password) {
      return res.status(400).json({
        success: false,
        message: 'Username/email and password are required',
      });
    }

    if (requestedRole && !validRoles.includes(requestedRole)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid login role selected',
      });
    }

    const user = await findAccountByIdentifier(loginIdentifier, '+password +activeSessions');

    if (!user || !user.password) {
      await trackLoginActivity(req, {
        identifier: loginIdentifier,
        status: 'failed',
        deviceContext,
      });
      return res.status(401).json({
        success: false,
        message: 'Invalid credentials',
      });
    }

    if (user.isBlocked) {
      await trackLoginActivity(req, {
        identifier: loginIdentifier,
        status: 'blocked',
        user,
        deviceContext,
        alertType: 'blocked-account',
      });
      return res.status(403).json({
        success: false,
        message: 'Account is blocked due to multiple failed login attempts',
      });
    }

    if (user.isActive === false) {
      await trackLoginActivity(req, {
        identifier: loginIdentifier,
        status: 'failed',
        user,
        deviceContext,
        alertType: 'inactive-account',
      });
      return res.status(403).json({
        success: false,
        message: 'Account is inactive. Please contact an administrator.',
      });
    }

    if (requestedRole && user.role !== requestedRole) {
      await trackLoginActivity(req, {
        identifier: loginIdentifier,
        status: 'failed',
        user,
        deviceContext,
        alertType: 'role-mismatch',
      });
      return res.status(403).json({
        success: false,
        message: `Access denied. ${requestedRole.charAt(0).toUpperCase() + requestedRole.slice(1)} credentials required.`,
      });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      user.failedAttempts += 1;
      if (user.failedAttempts >= 5) {
        user.isBlocked = true;
      }

      await user.save({ validateBeforeSave: false });
      await trackLoginActivity(req, {
        identifier: loginIdentifier,
        status: user.isBlocked ? 'blocked' : 'failed',
        user,
        deviceContext,
        alertType: 'invalid-password',
      });

      return res.status(401).json({
        success: false,
        message: user.isBlocked ? 'Account blocked after 5 failed login attempts' : 'Invalid credentials',
      });
    }

    const accountModel = getAccountModelName(user);
    const hadFailureState = Boolean(user.failedAttempts || user.isBlocked);
    user.failedAttempts = 0;
    user.isBlocked = false;
    if (hadFailureState) {
      await user.save({ validateBeforeSave: false });
    }

    await ensureBaseSubscriptionForAccount({
      account: user,
      accountModel,
      source: 'migration',
    });

    const trustedState = await validateTrustedDevice({
      req,
      account: user,
      accountModel,
    });

    if (!trustedState.trusted) {
      const challenge = await createOtpChallenge({
        account: user,
        accountModel,
        deviceContext,
        rememberRequested: rememberRequested || ['admin', 'manager'].includes(user.role),
        res,
      });

      try {
        await sendLoginOtpEmail(user, {
          otpCode: challenge.otpCode,
          expiresInMinutes: OTP_EXPIRY_MINUTES,
          ipAddress: deviceContext.ipAddress,
          browser: deviceContext.browser,
          os: deviceContext.os,
          deviceName: deviceContext.deviceName,
          deviceType: deviceContext.deviceType,
        });
      } catch (emailError) {
        clearPendingAuthCookie(res);
        return next(new AppError(`OTP email could not be sent: ${emailError.message}`, 500));
      }

      await trackLoginActivity(req, {
        identifier: loginIdentifier,
        status: 'otp_required',
        user,
        accountModel,
        deviceContext,
        trustedDevice: false,
        suspicious: true,
        alertType: trustedState.reason || 'new-device',
      });

      return res.status(202).json({
        success: true,
        requiresOtp: true,
        message: 'OTP sent to your registered email. Verify this device before continuing.',
        otpExpiresAt: challenge.expiresAt,
        device: {
          ipAddress: deviceContext.ipAddress,
          browser: deviceContext.browser,
          os: deviceContext.os,
          deviceName: deviceContext.deviceName,
          deviceType: deviceContext.deviceType,
        },
      });
    }

    user.failedAttempts = 0;
    user.isBlocked = false;
    user.lastLogin = new Date();
    const subscription = await buildSubscriptionSummary({
      account: user,
      accountModel,
    });
    await issueAuthenticatedSession({
      account: user,
      accountModel,
      deviceContext,
      trustedDeviceId: trustedState.trustedDevice?._id || null,
      res,
    });

    await trackLoginActivity(req, {
      identifier: loginIdentifier,
      status: 'success',
      user,
      accountModel,
      deviceContext,
      trustedDevice: true,
      suspicious: false,
    });

    return res.status(200).json({
      success: true,
      message: 'Login successful',
      user: sanitizeUser(user),
      trustedDevice: true,
      requiresRememberDevicePrompt: false,
      subscription,
    });
  } catch (error) {
    return next(error);
  }
};

const verifyLoginOtp = async (req, res, next) => {
  try {
    const otp = String(req.body?.otp || '').trim();
    const rememberDevice = req.body?.rememberDevice === true;

    if (!/^\d{6}$/.test(otp)) {
      return res.status(400).json({
        success: false,
        message: 'Enter a valid 6-digit OTP.',
      });
    }

    const verification = await verifyOtpChallenge(req, otp);
    const account = await findAccountById(
      verification.pendingState.role,
      verification.pendingState.accountId,
      '+activeSessions'
    );

    if (!account) {
      throw new AppError('Account not found', 404);
    }

    const accountModel = verification.pendingState.accountModel;
    account.failedAttempts = 0;
    account.isBlocked = false;
    account.lastLogin = new Date();

    const observedDevice = await createObservedDeviceRecord({
      account,
      accountModel,
      deviceContext: verification.deviceContext,
      trusted: false,
    });

    await issueAuthenticatedSession({
      account,
      accountModel,
      deviceContext: verification.deviceContext,
      trustedDeviceId: observedDevice?._id || null,
      res,
    });

    let trustedDeviceSaved = false;
    if (rememberDevice) {
      await rememberTrustedDevice({
        account,
        accountModel,
        deviceContext: verification.deviceContext,
        res,
      });
      trustedDeviceSaved = true;
    }

    const subscription = await buildSubscriptionSummary({
      account,
      accountModel,
    });

    await trackLoginActivity(req, {
      identifier: account.email,
      status: 'success',
      user: account,
      accountModel,
      deviceContext: verification.deviceContext,
      trustedDevice: trustedDeviceSaved,
      suspicious: true,
      alertType: 'new-device-verified',
    });

    return res.status(200).json({
      success: true,
      message: 'OTP verified successfully.',
      user: sanitizeUser(account),
      trustedDevice: trustedDeviceSaved,
      requiresRememberDevicePrompt: !trustedDeviceSaved,
      subscription,
    });
  } catch (error) {
    return next(error);
  }
};

const resendLoginOtp = async (req, res, next) => {
  try {
    const pendingToken = req.cookies?.pendingAuth;
    if (!pendingToken) {
      throw new AppError('OTP verification is not active. Please sign in again.', 401);
    }

    const decoded = jwt.verify(pendingToken, process.env.JWT_SECRET, {
      issuer: 'obsidian-auth',
      audience: 'obsidian-auth-client',
    });

    const account = await findAccountById(decoded.role, decoded.accountId);
    if (!account) {
      throw new AppError('Account not found', 404);
    }

    const challenge = await resendOtpChallenge({
      req,
      res,
      account,
      accountModel: decoded.accountModel,
    });

    await sendLoginOtpEmail(account, {
      otpCode: challenge.otpCode,
      expiresInMinutes: OTP_EXPIRY_MINUTES,
      ipAddress: challenge.verification.ipAddress,
      browser: challenge.verification.browser,
      os: challenge.verification.os,
      deviceName: challenge.verification.deviceName,
      deviceType: challenge.verification.deviceType,
    });

    return res.status(200).json({
      success: true,
      message: 'A fresh OTP has been sent to your registered email.',
      otpExpiresAt: challenge.expiresAt,
    });
  } catch (error) {
    return next(error);
  }
};

const logout = async (req, res) => {
  const token = req.cookies?.token;

  if (token) {
    try {
      const decoded = jwt.verify(token, process.env.JWT_SECRET, {
        issuer: 'obsidian-auth',
        audience: 'obsidian-auth-client',
      });

      const account = await findAccountById(decoded.role, decoded.id, '+activeSessions');
      if (account && decoded.sid) {
        await invalidateSession(account, decoded.sid);
      }
    } catch (error) {
      // Always continue logout flow even if the token has already expired.
    }
  }

  clearAuthCookie(res);
  clearPendingAuthCookie(res);

  return res.status(200).json({
    success: true,
    message: 'Logout successful',
  });
};

const getMyIp = async (req, res, next) => {
  try {
    const ipAddress = getClientIp(req);

    return res.status(200).json({
      success: true,
      ipAddress,
      location: getLocationForIp(ipAddress),
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    return next(error);
  }
};

const getCurrentUser = async (req, res, next) => {
  try {
    const user = await findAccountById(req.user.role, req.user.id);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    return res.status(200).json({
      success: true,
      user: sanitizeUser(user),
    });
  } catch (error) {
    return next(error);
  }
};

const listTrustedDevices = async (req, res, next) => {
  try {
    const account = await findAccountById(req.user.role, req.user.id);
    if (!account) {
      throw new AppError('User not found', 404);
    }

    const devices = await listTrustedDevicesForAccount({
      account,
      accountModel: req.user.userModel || getAccountModelName(account),
    });

    return res.status(200).json({
      success: true,
      devices,
    });
  } catch (error) {
    return next(error);
  }
};

const rememberCurrentDevice = async (req, res, next) => {
  try {
    const account = await findAccountById(req.user.role, req.user.id);
    if (!account) {
      throw new AppError('User not found', 404);
    }

    const accountModel = req.user.userModel || getAccountModelName(account);
    const device = await rememberTrustedDevice({
      account,
      accountModel,
      deviceContext: getDeviceContext(req),
      res,
    });
    const safeDevice = typeof device.toObject === 'function' ? device.toObject() : { ...device };
    delete safeDevice.deviceToken;

    return res.status(200).json({
      success: true,
      message: 'This device is now trusted for 30 days.',
      device: safeDevice,
    });
  } catch (error) {
    return next(error);
  }
};

const removeTrustedDevice = async (req, res, next) => {
  try {
    const account = await findAccountById(req.user.role, req.user.id);
    if (!account) {
      throw new AppError('User not found', 404);
    }

    const accountModel = req.user.userModel || getAccountModelName(account);
    const device = await revokeTrustedDevice({
      account,
      accountModel,
      deviceId: req.params.deviceId,
    });

    const currentCookie = req.cookies?.trustedDevice;
    if (currentCookie) {
      try {
        const decoded = jwt.verify(currentCookie, process.env.JWT_SECRET, {
          issuer: 'obsidian-auth',
          audience: 'obsidian-auth-client',
        });
        if (String(decoded.deviceId) === String(device._id)) {
          clearTrustedDeviceCookie(res);
        }
      } catch (error) {
        clearTrustedDeviceCookie(res);
      }
    }

    return res.status(200).json({
      success: true,
      message: 'Trusted device removed successfully.',
    });
  } catch (error) {
    return next(error);
  }
};

const uploadProfileImage = async (req, res, next) => {
  let newStoredAsset = null;

  try {
    const incomingFiles = normalizeIncomingFiles(req);
    if (!incomingFiles.length) {
      return res.status(400).json({
        success: false,
        message: 'A profile image is required',
      });
    }

    const account = await findAccountById(req.user.role, req.user.id);
    if (!account) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    newStoredAsset = await uploadValidatedFile({
      file: incomingFiles[0],
      user: req.user,
      folder: 'users',
      scope: 'profile-image',
      imageOnly: true,
      metadata: {
        accountid: req.user.id,
        accountrole: req.user.role,
      },
    });

    const previousProfileImage = toPlainProfileImage(account.profileImage);

    account.profileImage = buildProfileImagePayload(newStoredAsset);
    await account.save({ validateBeforeSave: false });

    if (previousProfileImage?.storageKey || previousProfileImage?.originalName) {
      try {
        await deleteStoredAsset(previousProfileImage);
      } catch (cleanupError) {
        console.error(`Profile image cleanup failed: ${cleanupError.message}`);
      }
    }

    return res.status(200).json({
      success: true,
      message: 'Profile image updated successfully',
      user: sanitizeUser(account),
    });
  } catch (error) {
    if (newStoredAsset) {
      try {
        await deleteStoredAsset(newStoredAsset);
      } catch (cleanupError) {
        console.error(`Profile image rollback failed: ${cleanupError.message}`);
      }
    }

    return next(error);
  }
};

const deleteProfileImage = async (req, res, next) => {
  try {
    const account = await findAccountById(req.user.role, req.user.id);
    if (!account) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    if (!account.profileImage?.storageKey && !account.profileImage?.originalName) {
      return res.status(200).json({
        success: true,
        message: 'No profile image to remove',
        user: sanitizeUser(account),
      });
    }

    const previousProfileImage = toPlainProfileImage(account.profileImage);

    account.profileImage = null;
    await account.save({ validateBeforeSave: false });
    await deleteStoredAsset(previousProfileImage);

    return res.status(200).json({
      success: true,
      message: 'Profile image removed successfully',
      user: sanitizeUser(account),
    });
  } catch (error) {
    return next(error);
  }
};

const streamProfileImage = async (req, res, next) => {
  try {
    const account = await findAccountById(req.user.role, req.user.id);
    if (!account) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    if (!account.profileImage?.storageKey && !account.profileImage?.originalName) {
      throw new AppError('Profile image not found', 404);
    }

    await streamStoredAsset(account.profileImage, res, {
      fileName: account.profileImage.originalName || `${req.user.role}-profile-image`,
      inline: true,
    });
    return undefined;
  } catch (error) {
    return next(error);
  }
};

const getMyLoginActivity = async (req, res, next) => {
  try {
    const limit = Math.min(Math.max(Number(req.query.limit) || 10, 1), 50);
    const activities = await LoginActivity.find({
      userId: req.user.id,
      role: req.user.role,
    })
      .sort({ loginAt: -1 })
      .limit(limit)
      .lean();

    return res.status(200).json({
      success: true,
      activities,
    });
  } catch (error) {
    return next(error);
  }
};

const getAdminOverview = async (req, res, next) => {
  try {
    const [totalUsers, blockedUsers, blockedAdmins] = await Promise.all([
      User.countDocuments(),
      User.countDocuments({ isBlocked: true }),
      Admin.countDocuments({ isBlocked: true }),
    ]);

    const last24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const [recentSuccessLogins, recentFailedLogins, blockedLogins] = await Promise.all([
      LoginActivity.countDocuments({ status: 'success', loginAt: { $gte: last24h } }),
      LoginActivity.countDocuments({ status: 'failed', loginAt: { $gte: last24h } }),
      LoginActivity.countDocuments({ status: 'blocked', loginAt: { $gte: last24h } }),
    ]);

    return res.status(200).json({
      success: true,
      stats: {
        totalUsers,
        recentSuccessLogins,
        recentFailedLogins,
        blockedLogins,
        blockedAccounts: blockedUsers + blockedAdmins,
      },
    });
  } catch (error) {
    return next(error);
  }
};

const getRecentLoginActivity = async (req, res, next) => {
  try {
    const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);
    const query = {};

    if (req.query.status) {
      query.status = {
        $in: String(req.query.status)
          .split(',')
          .map((value) => securityUtils.sanitizeText(value, 30))
          .filter(Boolean),
      };
    }

    if (req.query.user) {
      const value = securityUtils.sanitizeText(req.query.user, 120);
      query.$or = [
        { email: value.toLowerCase() },
        { name: new RegExp(`^${escapeRegExp(value)}$`, 'i') },
        { username: new RegExp(`^${escapeRegExp(value)}$`, 'i') },
      ];
    }

    if (req.query.from || req.query.to) {
      query.loginAt = {};
      if (req.query.from) {
        query.loginAt.$gte = new Date(req.query.from);
      }
      if (req.query.to) {
        query.loginAt.$lte = new Date(req.query.to);
      }
    }

    const activities = await LoginActivity.find(query)
      .sort({ loginAt: -1 })
      .limit(limit)
      .lean();

    return res.status(200).json({
      success: true,
      activities,
    });
  } catch (error) {
    return next(error);
  }
};

const getAllUsers = async (req, res, next) => {
  try {
    const page = Math.max(Number(req.query.page) || 1, 1);
    const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);
    const skip = (page - 1) * limit;

    const [users, total] = await Promise.all([
      User.find().select('-password').skip(skip).limit(limit).lean(),
      User.countDocuments(),
    ]);

    return res.status(200).json({
      success: true,
      users,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    return next(error);
  }
};

const updateUser = async (req, res, next) => {
  try {
    const { userId } = req.params;
    const name = securityUtils.sanitizeText(req.body?.name, 80);
    const email = securityUtils.normalizeEmail(req.body?.email);
    const role = securityUtils.sanitizeText(req.body?.role, 20).toLowerCase();
    const { isBlocked } = req.body;

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    if (name) {
      user.name = name;
    }

    if (email) {
      if (!securityUtils.validateEmail(email)) {
        return res.status(400).json({
          success: false,
          message: 'Enter a valid email address',
        });
      }

      const existing = await User.findOne({
        email,
        _id: { $ne: userId },
      });

      if (existing) {
        return res.status(400).json({
          success: false,
          message: 'Email already in use',
        });
      }

      user.email = email;
    }

    if (role && ['user', 'manager'].includes(role)) {
      user.role = role;
    }

    if (typeof isBlocked === 'boolean') {
      user.isBlocked = isBlocked;
      if (isBlocked) {
        user.failedAttempts = 0;
      }
    }

    await user.save();

    return res.status(200).json({
      success: true,
      message: 'User updated successfully',
      user: sanitizeUser(user),
    });
  } catch (error) {
    return next(error);
  }
};

const deleteUser = async (req, res, next) => {
  try {
    const { userId } = req.params;
    const user = await User.findById(userId);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    const previousProfileImage = toPlainProfileImage(user.profileImage);

    await User.findByIdAndDelete(userId);

    if (previousProfileImage?.storageKey || previousProfileImage?.originalName) {
      try {
        await deleteStoredAsset(previousProfileImage);
      } catch (cleanupError) {
        console.error(`Deleted user profile image cleanup failed: ${cleanupError.message}`);
      }
    }

    return res.status(200).json({
      success: true,
      message: 'User deleted successfully',
    });
  } catch (error) {
    return next(error);
  }
};

const toggleUserBlock = async (req, res, next) => {
  try {
    const { userId } = req.params;
    const { isBlocked } = req.body;
    const user = await User.findById(userId);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    user.isBlocked = Boolean(isBlocked);
    if (user.isBlocked) {
      user.failedAttempts = 0;
    }

    await user.save();

    return res.status(200).json({
      success: true,
      message: user.isBlocked ? 'User blocked successfully' : 'User unblocked successfully',
    });
  } catch (error) {
    return next(error);
  }
};

const changePassword = async (req, res, next) => {
  try {
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '');

    if (!currentPassword || !newPassword) {
      return res.status(400).json({
        success: false,
        message: 'Current password and new password are required',
      });
    }

    const passwordValidation = securityUtils.validatePasswordComplexity(newPassword);
    if (!passwordValidation.valid) {
      return res.status(400).json({
        success: false,
        message: passwordValidation.message,
      });
    }

    const account = await findAccountById(req.user.role, req.user.id, '+password +activeSessions');
    if (!account || !account.password) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    const isMatch = await bcrypt.compare(currentPassword, account.password);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: 'Current password is incorrect',
      });
    }

    account.password = newPassword;
    account.passwordChangedAt = new Date();
    account.passwordResetTokenHash = undefined;
    account.passwordResetExpiresAt = undefined;
    account.passwordResetRequestedAt = undefined;
    account.failedAttempts = 0;
    account.isBlocked = false;
    await account.save();

    await invalidateAllSessions(account);
    clearAuthCookie(res);
    clearPendingAuthCookie(res);
    clearTrustedDeviceCookie(res);

    return res.status(200).json({
      success: true,
      message: 'Password updated successfully. Please log in again.',
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  deleteProfileImage,
  register,
  login,
  verifyLoginOtp,
  resendLoginOtp,
  logout,
  listTrustedDevices,
  rememberCurrentDevice,
  removeTrustedDevice,
  getMyIp,
  getCurrentUser,
  getMyLoginActivity,
  getAdminOverview,
  getRecentLoginActivity,
  changePassword,
  getAllUsers,
  streamProfileImage,
  updateUser,
  uploadProfileImage,
  deleteUser,
  toggleUserBlock,
};
