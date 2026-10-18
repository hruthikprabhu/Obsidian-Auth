const UAParser = require('ua-parser-js');
const Admin = require('../models/Admin');
const User = require('../models/User');
const PasswordResetToken = require('../models/PasswordResetToken');
const { sendMail } = require('../utils/mailer');
const { getClientIp } = require('../utils/ip');
const {
  PASSWORD_RESET_TTL_MINUTES,
  createPasswordResetToken,
  hashValue,
  normalizeEmail,
  sanitizeText,
  validateEmail,
  validatePasswordComplexity,
} = require('../utils/security');

const shouldExposeResetToken = () => process.env.EXPOSE_RESET_TOKEN === 'true';
const shouldAllowPreviewFallback = () =>
  process.env.NODE_ENV !== 'production' &&
  process.env.ALLOW_DEMO_RESET_FALLBACK !== 'false';

const isLocalAddress = (value) => {
  try {
    const parsed = new URL(String(value || ''));
    return ['localhost', '127.0.0.1'].includes(parsed.hostname);
  } catch (error) {
    return false;
  }
};

const parseUserAgent = (ua) => {
  const parser = new UAParser(String(ua || ''));
  const result = parser.getResult();
  const browser = result.browser?.name || 'Unknown browser';
  const osName = result.os?.name || 'Unknown OS';
  const deviceName =
    result.device?.model ||
    result.device?.vendor ||
    result.device?.type ||
    'Desktop';

  return {
    browser,
    deviceName,
    deviceInfo: [browser, osName, deviceName].filter(Boolean).join(' | '),
  };
};

const getFrontendBaseUrl = (req) => {
  const configured =
    process.env.CLIENT_URL ||
    process.env.FRONTEND_URL;
  const requestOrigin = `${req.protocol}://${req.get('host')}`;

  if (configured) {
    const normalizedConfigured = configured.replace(/\/$/, '');

    if (
      process.env.NODE_ENV !== 'production' &&
      isLocalAddress(normalizedConfigured) &&
      isLocalAddress(requestOrigin) &&
      normalizedConfigured !== requestOrigin
    ) {
      return requestOrigin;
    }

    return normalizedConfigured;
  }

  return requestOrigin;
};

const findAccountByEmail = async (email) => {
  const [admin, user] = await Promise.all([
    Admin.findOne({ email }),
    User.findOne({ email }),
  ]);

  if (admin) {
    return { account: admin, accountModel: 'Admin' };
  }

  if (user) {
    return { account: user, accountModel: 'User' };
  }

  return { account: null, accountModel: null };
};

const findAccountByModel = async (accountModel, userId) => {
  if (accountModel === 'Admin') {
    const admin = await Admin.findById(userId).select('+password');
    if (admin) {
      return admin;
    }
  }

  return User.findById(userId).select('+password');
};

const clearAccountResetState = async (account) => {
  account.passwordResetTokenHash = undefined;
  account.passwordResetExpiresAt = undefined;
  account.passwordResetRequestedAt = undefined;
  await account.save({ validateBeforeSave: false });
};

const buildResetEmailTemplate = ({
  resetUrl,
  ipAddress,
  deviceInfo,
  expiresAt,
  email,
}) => {
  return `
    <div style="margin:0;padding:28px;background:#050b16;font-family:Arial,sans-serif;color:#e2ecf8;">
      <div style="max-width:640px;margin:0 auto;border:1px solid rgba(110,169,255,0.18);border-radius:24px;overflow:hidden;background:linear-gradient(180deg,#0a1220 0%,#09101c 100%);box-shadow:0 24px 60px rgba(0,0,0,0.35);">
        <div style="padding:28px 32px;border-bottom:1px solid rgba(148,163,184,0.15);background:radial-gradient(circle at top right,rgba(52,211,153,0.16),transparent 35%),radial-gradient(circle at top left,rgba(96,165,250,0.16),transparent 34%),linear-gradient(135deg,#0b1324 0%,#101a30 100%);">
          <div style="display:inline-flex;align-items:center;gap:10px;padding:8px 14px;border:1px solid rgba(96,165,250,0.18);border-radius:999px;background:rgba(7,14,24,0.68);color:#93c5fd;font-size:12px;letter-spacing:0.18em;text-transform:uppercase;">
            ObsidianAuth Security
          </div>
          <h1 style="margin:18px 0 10px;font-size:30px;line-height:1.15;color:#f8fbff;">Reset your ObsidianAuth password</h1>
          <p style="margin:0;font-size:15px;line-height:1.75;color:#b8c7da;">
            A password reset was requested for <strong style="color:#ffffff;">${email}</strong>. If this was you, use the secure link below to continue.
          </p>
        </div>
        <div style="padding:30px 32px;">
          <div style="margin-bottom:24px;padding:18px;border:1px solid rgba(148,163,184,0.14);border-radius:18px;background:rgba(8,14,24,0.78);">
            <p style="margin:0 0 10px;color:#7dd3fc;font-size:13px;text-transform:uppercase;letter-spacing:0.14em;">Request snapshot</p>
            <p style="margin:0 0 8px;color:#d6e4f4;font-size:14px;line-height:1.7;"><strong>IP Address:</strong> ${ipAddress}</p>
            <p style="margin:0 0 8px;color:#d6e4f4;font-size:14px;line-height:1.7;"><strong>Device:</strong> ${deviceInfo}</p>
            <p style="margin:0;color:#d6e4f4;font-size:14px;line-height:1.7;"><strong>Expires:</strong> ${expiresAt.toLocaleString()}</p>
          </div>
          <div style="margin:0 0 22px;text-align:center;">
            <a href="${resetUrl}" style="display:inline-block;padding:15px 26px;border-radius:999px;background:linear-gradient(135deg,#60a5fa,#22c55e);color:#03111d;text-decoration:none;font-weight:700;font-size:15px;">
              Reset Password
            </a>
          </div>
          <p style="margin:0 0 10px;color:#9db0c8;font-size:14px;line-height:1.7;">
            This link is valid for ${PASSWORD_RESET_TTL_MINUTES} minutes and can only be used once.
          </p>
          <p style="margin:0 0 18px;color:#9db0c8;font-size:14px;line-height:1.7;">
            If the button does not work, copy this secure URL into your browser:
          </p>
          <p style="margin:0;padding:14px 16px;border-radius:16px;background:rgba(8,14,24,0.78);border:1px solid rgba(148,163,184,0.12);word-break:break-all;color:#e2ecf8;font-size:13px;line-height:1.7;">
            ${resetUrl}
          </p>
        </div>
        <div style="padding:18px 32px;border-top:1px solid rgba(148,163,184,0.12);background:rgba(6,10,18,0.84);color:#7f90a9;font-size:12px;line-height:1.7;">
          If you did not request this reset, you can ignore this message. For support, contact ${process.env.SMTP_EMAIL || process.env.EMAIL_USER || 'your security administrator'}.
        </div>
      </div>
    </div>
  `;
};

const createAndSendResetToken = async ({ account, accountModel, req }) => {
  const { token, tokenHash, expiresAt } = createPasswordResetToken();
  const ipAddress = getClientIp(req);
  const { deviceInfo } = parseUserAgent(req.headers['user-agent'] || '');
  const frontendBaseUrl = getFrontendBaseUrl(req);
  const resetUrl = `${frontendBaseUrl}/reset-password.html?token=${encodeURIComponent(token)}`;

  await PasswordResetToken.deleteMany({
    userId: account._id,
    accountModel,
  });

  await PasswordResetToken.create({
    userId: account._id,
    accountModel,
    email: account.email,
    token: tokenHash,
    ipAddress,
    deviceInfo,
    expiresAt,
  });

  account.passwordResetTokenHash = tokenHash;
  account.passwordResetExpiresAt = expiresAt;
  account.passwordResetRequestedAt = new Date();
  await account.save({ validateBeforeSave: false });

  try {
    await sendMail({
      from: process.env.EMAIL_FROM || `ObsidianAuth <${process.env.SMTP_EMAIL || process.env.EMAIL_USER || 'noreply@obsidianauth.local'}>`,
      to: account.email,
      subject: 'Reset Your ObsidianAuth Password',
      html: buildResetEmailTemplate({
        resetUrl,
        ipAddress,
        deviceInfo,
        expiresAt,
        email: account.email,
      }),
    });
  } catch (error) {
    if (shouldAllowPreviewFallback()) {
      return {
        token,
        expiresAt,
        resetUrl,
        deliveryMode: 'preview',
        message: 'Email delivery is unavailable locally. A secure reset preview link has been generated for this demo.',
      };
    }

    await PasswordResetToken.deleteMany({
      userId: account._id,
      accountModel,
    });
    await clearAccountResetState(account);

    const smtpError = new Error('Password reset email could not be sent. Check SMTP configuration and try again.');
    smtpError.statusCode = 503;
    smtpError.cause = error;
    throw smtpError;
  }

  return {
    token,
    expiresAt,
    resetUrl,
    deliveryMode: 'email',
  };
};

const requestPasswordReset = async (req, res, next) => {
  try {
    const email = normalizeEmail(req.body?.email);

    if (!validateEmail(email)) {
      return res.status(400).json({
        success: false,
        message: 'Enter a valid registered email address',
      });
    }

    const { account, accountModel } = await findAccountByEmail(email);

    if (account) {
      const issued = await createAndSendResetToken({
        account,
        accountModel,
        req,
      });

      return res.status(200).json({
        success: true,
        message: issued.message || 'If an account exists for this email, a reset link has been sent to your email',
        deliveryMode: issued.deliveryMode || 'email',
        ...(issued.deliveryMode === 'preview'
          ? { previewUrl: issued.resetUrl }
          : {}),
        ...(shouldExposeResetToken()
          ? { resetToken: issued.token, expiresAt: issued.expiresAt.toISOString() }
          : {}),
      });
    }

    return res.status(200).json({
      success: true,
      message: 'If an account exists for this email, a reset link has been sent to your email',
    });
  } catch (error) {
    return next(error);
  }
};

const sendPasswordResetEmail = async (req, res, next) => {
  try {
    const email = normalizeEmail(req.user?.email);
    const accountModel = req.user?.role === 'admin' ? 'Admin' : 'User';
    const account = await findAccountByModel(accountModel, req.user?.id);

    if (!account || normalizeEmail(account.email) !== email) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    const issued = await createAndSendResetToken({
      account,
      accountModel,
      req,
    });

    return res.status(200).json({
      success: true,
      message: issued.message || 'Password reset email has been sent to your registered email address',
      deliveryMode: issued.deliveryMode || 'email',
      ...(issued.deliveryMode === 'preview'
        ? { previewUrl: issued.resetUrl }
        : {}),
      ...(shouldExposeResetToken()
        ? { resetToken: issued.token, expiresAt: issued.expiresAt.toISOString() }
        : {}),
    });
  } catch (error) {
    return next(error);
  }
};

const verifyPasswordResetToken = async (req, res, next) => {
  try {
    const rawToken = sanitizeText(req.query?.token, 256);
    if (!rawToken) {
      return res.status(400).json({
        success: false,
        message: 'Token is required',
      });
    }

    const tokenHash = hashValue(rawToken);
    const resetRecord = await PasswordResetToken.findOne({
      token: tokenHash,
      expiresAt: { $gt: new Date() },
    }).lean();

    return res.status(200).json({
      success: true,
      valid: Boolean(resetRecord),
      expiresAt: resetRecord?.expiresAt || null,
    });
  } catch (error) {
    return next(error);
  }
};

const resetPassword = async (req, res, next) => {
  try {
    const rawToken = sanitizeText(req.body?.token, 256);
    const password = String(req.body?.password || '');
    const confirmPassword = String(req.body?.confirmPassword || '');

    if (!rawToken || !password || !confirmPassword) {
      return res.status(400).json({
        success: false,
        message: 'Token, new password, and password confirmation are required',
      });
    }

    if (password !== confirmPassword) {
      return res.status(400).json({
        success: false,
        message: 'Passwords do not match',
      });
    }

    const passwordValidation = validatePasswordComplexity(password);
    if (!passwordValidation.valid) {
      return res.status(400).json({
        success: false,
        message: passwordValidation.message,
      });
    }

    const resetRecord = await PasswordResetToken.findOne({
      token: hashValue(rawToken),
      expiresAt: { $gt: new Date() },
    }).select('+token');

    if (!resetRecord) {
      return res.status(400).json({
        success: false,
        message: 'Invalid or expired reset token',
      });
    }

    const account = await findAccountByModel(resetRecord.accountModel, resetRecord.userId);
    if (!account || normalizeEmail(account.email) !== normalizeEmail(resetRecord.email)) {
      await PasswordResetToken.deleteOne({ _id: resetRecord._id });
      return res.status(400).json({
        success: false,
        message: 'Invalid or expired reset token',
      });
    }

    account.password = password;
    account.passwordChangedAt = new Date();
    account.failedAttempts = 0;
    account.isBlocked = false;
    account.passwordResetTokenHash = undefined;
    account.passwordResetExpiresAt = undefined;
    account.passwordResetRequestedAt = undefined;
    await account.save();

    await PasswordResetToken.deleteMany({
      userId: resetRecord.userId,
      accountModel: resetRecord.accountModel,
    });

    res.clearCookie('token', {
      httpOnly: true,
      sameSite: 'strict',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
    });

    return res.status(200).json({
      success: true,
      message: 'Password has been reset successfully',
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  requestPasswordReset,
  resetPassword,
  sendPasswordResetEmail,
  verifyPasswordResetToken,
};
