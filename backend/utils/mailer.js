const nodemailer = require('nodemailer');

const DEFAULT_APP_NAME = 'Obsidian Auth';
const DEFAULT_PUBLIC_APP_NAME = 'ObsidianAuth';
const DEFAULT_SUPPORT_EMAIL = 'noreply@obsidianauth.local';
const DEFAULT_FRONTEND_URL = 'http://localhost:5000';
const DEFAULT_WELCOME_FEATURES = [
  {
    title: 'Enterprise Authentication',
    description:
      'JWT-backed sessions, secure cookies, and role-aware sign-ins protect every login flow.',
  },
  {
    title: 'Operational Visibility',
    description:
      'Live activity signals and platform telemetry keep account access and usage easy to monitor.',
  },
  {
    title: 'Recovery Security',
    description:
      'Protected password reset delivery and account recovery controls are already built into the platform.',
  },
];

const getMailerConfig = () => ({
  host: process.env.SMTP_HOST || process.env.EMAIL_HOST || 'smtp.gmail.com',
  port: Number.parseInt(process.env.SMTP_PORT || process.env.EMAIL_PORT, 10) || 587,
  secure: false,
  auth: {
    user: process.env.SMTP_EMAIL || process.env.EMAIL_USER,
    pass: process.env.SMTP_PASSWORD || process.env.EMAIL_PASS,
  },
});

const getAppName = () => process.env.APP_NAME || DEFAULT_APP_NAME;

const getPublicAppName = () =>
  process.env.PUBLIC_APP_NAME || getAppName().replace(/\s+/g, '') || DEFAULT_PUBLIC_APP_NAME;

const getSupportEmail = () =>
  process.env.SMTP_EMAIL || process.env.EMAIL_USER || DEFAULT_SUPPORT_EMAIL;

const getEmailFrom = () =>
  process.env.EMAIL_FROM || `${getPublicAppName()} <${getSupportEmail()}>`;

const isLocalAddress = (value) => {
  try {
    const parsed = new URL(String(value || ''));
    return ['localhost', '127.0.0.1'].includes(parsed.hostname);
  } catch (error) {
    return false;
  }
};

const getFrontendBaseUrl = (req) => {
  const configured = process.env.CLIENT_URL || process.env.FRONTEND_URL;
  const requestOrigin = req ? `${req.protocol}://${req.get('host')}` : '';

  if (configured) {
    const normalizedConfigured = String(configured).replace(/\/$/, '');

    if (
      req &&
      process.env.NODE_ENV !== 'production' &&
      isLocalAddress(normalizedConfigured) &&
      isLocalAddress(requestOrigin) &&
      normalizedConfigured !== requestOrigin
    ) {
      return requestOrigin;
    }

    return normalizedConfigured;
  }

  return requestOrigin || DEFAULT_FRONTEND_URL;
};

const createTransporter = () => nodemailer.createTransport(getMailerConfig());

const sendMail = async (options) => {
  const transporter = createTransporter();
  return transporter.sendMail(options);
};

const escapeHtml = (value) =>
  String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const joinUrl = (baseUrl, path = '') => {
  const normalizedBase = String(baseUrl || DEFAULT_FRONTEND_URL).replace(/\/$/, '');
  const normalizedPath = String(path || '').trim();

  if (!normalizedPath) {
    return normalizedBase;
  }

  if (/^https?:\/\//i.test(normalizedPath)) {
    return normalizedPath;
  }

  return `${normalizedBase}${normalizedPath.startsWith('/') ? normalizedPath : `/${normalizedPath}`}`;
};

const getDisplayName = (user) => {
  const fallbackEmail = String(user?.email || '').split('@')[0];
  return (
    user?.username ||
    user?.name ||
    user?.fullName ||
    fallbackEmail ||
    'there'
  );
};

const normalizeFeatureList = (featureList) => {
  const source = Array.isArray(featureList) && featureList.length
    ? featureList
    : DEFAULT_WELCOME_FEATURES;

  return source
    .map((feature) => {
      if (typeof feature === 'string') {
        return {
          title: feature,
          description: '',
        };
      }

      return {
        title: String(feature?.title || feature?.label || '').trim(),
        description: String(feature?.description || feature?.copy || '').trim(),
      };
    })
    .filter((feature) => feature.title);
};

const buildFeatureCards = (featureList) =>
  featureList
    .map(
      (feature) => `
        <tr>
          <td style="padding:0 0 14px;">
            <table role="presentation" width="100%" style="border-collapse:collapse;border:1px solid rgba(148,163,184,0.12);border-radius:18px;background:#10192d;">
              <tr>
                <td style="padding:16px 18px;">
                  <div style="margin:0 0 6px;color:#f8fbff;font-size:16px;font-weight:700;line-height:1.35;">
                    ${escapeHtml(feature.title)}
                  </div>
                  <div style="margin:0;color:#9db0c8;font-size:14px;line-height:1.7;">
                    ${escapeHtml(feature.description)}
                  </div>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      `
    )
    .join('');

const buildBrandedEmailShell = ({
  appName,
  preheader,
  eyebrow,
  title,
  intro,
  bodyHtml,
  footerHtml,
  supportEmail,
}) => `
  <!DOCTYPE html>
  <html lang="en">
    <head>
      <meta charset="UTF-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1.0" />
      <meta name="color-scheme" content="dark" />
      <meta name="supported-color-schemes" content="dark" />
      <title>${escapeHtml(title)} | ${escapeHtml(appName)}</title>
      <style>
        @media only screen and (max-width: 640px) {
          .email-shell {
            width: 100% !important;
          }

          .shell-padding {
            padding: 24px 18px !important;
          }

          .stack-column,
          .stat-cell,
          .action-cell {
            display: block !important;
            width: 100% !important;
          }

          .stat-cell {
            padding-right: 0 !important;
            padding-bottom: 12px !important;
          }

          .hero-title {
            font-size: 32px !important;
          }

          .action-button,
          .action-link {
            display: block !important;
            width: 100% !important;
            box-sizing: border-box !important;
            text-align: center !important;
          }

          .action-link {
            margin-top: 12px !important;
          }
        }
      </style>
    </head>
    <body style="margin:0;padding:0;background-color:#050810;background-image:radial-gradient(circle at top left, rgba(92,199,255,0.14), transparent 28%), radial-gradient(circle at top right, rgba(48,209,123,0.08), transparent 24%), linear-gradient(180deg, #060913 0%, #050810 100%);font-family:'Trebuchet MS','Segoe UI Variable','Segoe UI',Arial,sans-serif;color:#e5edf7;">
      <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">
        ${escapeHtml(preheader)}
      </div>
      <table role="presentation" width="100%" style="width:100%;border-collapse:collapse;">
        <tr>
          <td align="center" style="padding:28px 14px;">
            <table role="presentation" width="100%" class="email-shell" style="width:100%;max-width:680px;border-collapse:collapse;">
              <tr>
                <td style="padding:0;">
                  <table role="presentation" width="100%" style="width:100%;border-collapse:separate;border-spacing:0;border:1px solid rgba(148,163,184,0.16);border-radius:24px;overflow:hidden;background:#0c1220;box-shadow:0 24px 60px rgba(0,0,0,0.35);">
                    <tr>
                      <td class="shell-padding" style="padding:30px 32px;border-bottom:1px solid rgba(148,163,184,0.15);background:#07101b;background-image:radial-gradient(circle at 12% 12%, rgba(93,207,255,0.18), transparent 24%), radial-gradient(circle at 88% 12%, rgba(48,209,123,0.12), transparent 20%), radial-gradient(circle at 50% 78%, rgba(17,98,255,0.12), transparent 28%), linear-gradient(180deg, #03060d 0%, #07101b 48%, #050913 100%);">
                        <table role="presentation" width="100%" style="border-collapse:collapse;">
                          <tr>
                            <td class="stack-column" style="vertical-align:top;">
                              <table role="presentation" style="border-collapse:collapse;">
                                <tr>
                                  <td style="width:42px;height:42px;border-radius:14px;background:#132136;background-image:linear-gradient(135deg, rgba(96,165,250,0.26), rgba(34,197,94,0.18));border:1px solid rgba(148,163,184,0.18);color:#dff5ff;font-size:15px;font-weight:700;letter-spacing:0.06em;line-height:42px;text-align:center;">
                                    OA
                                  </td>
                                  <td style="padding-left:12px;color:#f8fbff;font-size:18px;font-weight:700;line-height:1.2;">
                                    ${escapeHtml(appName)}
                                  </td>
                                </tr>
                              </table>
                            </td>
                            <td class="stack-column" align="right" style="vertical-align:top;">
                              <div style="display:inline-block;padding:10px 14px;border:1px solid rgba(148,163,184,0.14);border-radius:999px;background:#080d18;background:rgba(8,13,24,0.7);color:#9db0c8;font-size:12px;line-height:1.2;">
                                <span style="display:inline-block;width:10px;height:10px;border-radius:999px;background:#30d17b;box-shadow:0 0 16px rgba(48,209,123,0.75);margin-right:8px;"></span>
                                Secure onboarding
                              </div>
                            </td>
                          </tr>
                        </table>
                        <div style="margin:22px 0 0;color:#9db0c8;font-size:12px;letter-spacing:0.26em;line-height:1.4;text-transform:uppercase;">
                          ${escapeHtml(eyebrow)}
                        </div>
                        <h1 class="hero-title" style="margin:16px 0 12px;color:#f8fbff;font-size:38px;line-height:1.02;font-weight:700;">
                          ${escapeHtml(title)}
                        </h1>
                        <p style="margin:0;color:#b8c7da;font-size:15px;line-height:1.8;">
                          ${escapeHtml(intro)}
                        </p>
                      </td>
                    </tr>
                    ${bodyHtml}
                    <tr>
                      <td class="shell-padding" style="padding:20px 32px;border-top:1px solid rgba(148,163,184,0.12);background:#060a12;background:rgba(6,10,18,0.84);">
                        ${footerHtml}
                        <div style="margin-top:10px;color:#7f90a9;font-size:12px;line-height:1.7;">
                          Support: <a href="mailto:${escapeHtml(supportEmail)}" style="color:#7dd3fc;text-decoration:none;">${escapeHtml(supportEmail)}</a>
                        </div>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </body>
  </html>
`;

const buildWelcomeEmailTemplate = ({
  appName,
  accountEmail,
  actionLabel,
  dashboardUrl,
  featureList,
  profileUrl,
  signInUrl,
  user,
}) => {
  const displayName = getDisplayName(user);
  const username = user?.username || displayName;
  const supportEmail = getSupportEmail();

  return buildBrandedEmailShell({
    appName,
    preheader: `Welcome to ${appName}. Your secure workspace is ready.`,
    eyebrow: 'Enterprise onboarding',
    title: `Welcome to ${appName}`,
    intro:
      `${appName} is ready for you. Sign in to access your dashboard, monitor activity, and manage your secure workspace from one place.`,
    supportEmail,
    bodyHtml: `
      <tr>
        <td class="shell-padding" style="padding:28px 32px 18px;">
          <table role="presentation" width="100%" style="border-collapse:collapse;border:1px solid rgba(110,169,255,0.16);border-radius:18px;background:#09101c;background:rgba(9,16,28,0.74);">
            <tr>
              <td style="padding:18px 18px 6px;color:#7dd3fc;font-size:13px;letter-spacing:0.14em;line-height:1.4;text-transform:uppercase;">
                Account snapshot
              </td>
            </tr>
            <tr>
              <td style="padding:0 18px 18px;">
                <table role="presentation" width="100%" style="border-collapse:collapse;">
                  <tr>
                    <td class="stat-cell" style="width:50%;padding:0 12px 0 0;vertical-align:top;">
                      <div style="padding:14px 16px;border:1px solid rgba(148,163,184,0.12);border-radius:16px;background:#10192d;">
                        <div style="margin:0 0 6px;color:#74839d;font-size:12px;letter-spacing:0.14em;line-height:1.4;text-transform:uppercase;">
                          Username
                        </div>
                        <div style="margin:0;color:#f8fbff;font-size:16px;font-weight:700;line-height:1.4;">
                          ${escapeHtml(username)}
                        </div>
                      </div>
                    </td>
                    <td class="stat-cell" style="width:50%;padding:0;vertical-align:top;">
                      <div style="padding:14px 16px;border:1px solid rgba(148,163,184,0.12);border-radius:16px;background:#10192d;">
                        <div style="margin:0 0 6px;color:#74839d;font-size:12px;letter-spacing:0.14em;line-height:1.4;text-transform:uppercase;">
                          Email
                        </div>
                        <div style="margin:0;color:#f8fbff;font-size:16px;font-weight:700;line-height:1.4;word-break:break-word;">
                          ${escapeHtml(accountEmail)}
                        </div>
                      </div>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
          </table>
        </td>
      </tr>
      <tr>
        <td class="shell-padding" style="padding:0 32px 12px;">
          <div style="margin:0 0 14px;color:#f8fbff;font-size:22px;font-weight:700;line-height:1.2;">
            What you can do next
          </div>
          <div style="margin:0 0 18px;color:#9db0c8;font-size:14px;line-height:1.75;">
            Your account is active and ready for the same secure experience shown across the website, from role-aware access to recovery protection and live activity visibility.
          </div>
          <table role="presentation" width="100%" style="border-collapse:collapse;">
            ${buildFeatureCards(featureList)}
          </table>
        </td>
      </tr>
      <tr>
        <td class="shell-padding" style="padding:8px 32px 18px;">
          <table role="presentation" style="border-collapse:collapse;">
            <tr>
              <td class="action-cell" style="padding:0 12px 12px 0;">
                <a class="action-button" href="${escapeHtml(dashboardUrl)}" style="display:inline-block;padding:14px 24px;border-radius:999px;background:#5cc7ff;background-image:linear-gradient(135deg, #5cc7ff, #1c99ff);color:#02131d;text-decoration:none;font-size:15px;font-weight:700;line-height:1.2;">
                  ${escapeHtml(actionLabel)}
                </a>
              </td>
              <td class="action-cell" style="padding:0 0 12px;">
                <a class="action-link" href="${escapeHtml(profileUrl)}" style="display:inline-block;padding:14px 22px;border-radius:999px;border:1px solid rgba(148,163,184,0.2);background:#172131;background:rgba(148,163,184,0.12);color:#e5edf7;text-decoration:none;font-size:15px;font-weight:700;line-height:1.2;">
                  Visit Your Profile
                </a>
              </td>
            </tr>
          </table>
          <div style="margin:2px 0 0;color:#9db0c8;font-size:13px;line-height:1.7;">
            If the buttons above do not open directly, sign in securely here:
            <a href="${escapeHtml(signInUrl)}" style="color:#7dd3fc;text-decoration:none;">${escapeHtml(signInUrl)}</a>
          </div>
        </td>
      </tr>
    `,
    footerHtml: `
      <div style="color:#9db0c8;font-size:12px;line-height:1.8;">
        You are receiving this message because a new account was successfully created for
        <strong style="color:#f8fbff;">${escapeHtml(accountEmail)}</strong>.
        If you were expecting a different onboarding route, sign in first and review your access from the dashboard.
      </div>
    `,
  });
};

const buildWelcomeEmailText = ({
  appName,
  accountEmail,
  actionLabel,
  dashboardUrl,
  featureList,
  profileUrl,
  signInUrl,
  user,
}) => {
  const displayName = getDisplayName(user);

  return [
    `Welcome to ${appName}, ${displayName}.`,
    '',
    `${appName} is ready for you. Sign in to access your secure dashboard and manage your workspace.`,
    '',
    `Username: ${user?.username || displayName}`,
    `Email: ${accountEmail}`,
    '',
    'Main features:',
    ...featureList.map(
      (feature) => `- ${feature.title}${feature.description ? `: ${feature.description}` : ''}`
    ),
    '',
    `${actionLabel}: ${dashboardUrl}`,
    `Visit Your Profile: ${profileUrl}`,
    `Secure sign-in: ${signInUrl}`,
  ].join('\n');
};

const buildOtpEmailTemplate = ({
  appName,
  user,
  otpCode,
  expiresInMinutes,
  ipAddress,
  browser,
  os,
  deviceName,
  deviceType,
}) => {
  const displayName = getDisplayName(user);
  const supportEmail = getSupportEmail();
  const deviceSummary = [browser, os, deviceName].filter(Boolean).join(' on ');

  return buildBrandedEmailShell({
    appName,
    preheader: `Your ${appName} verification code is ${otpCode}.`,
    eyebrow: 'Device verification',
    title: 'Verify this login attempt',
    intro:
      `We detected a login attempt that needs confirmation before dashboard access is granted. Enter the one-time password below within ${expiresInMinutes} minutes.`,
    supportEmail,
    bodyHtml: `
      <tr>
        <td class="shell-padding" style="padding:28px 32px 18px;">
          <table role="presentation" width="100%" style="border-collapse:collapse;border:1px solid rgba(110,169,255,0.18);border-radius:18px;background:#09101c;background:rgba(9,16,28,0.78);">
            <tr>
              <td style="padding:18px 18px 10px;color:#7dd3fc;font-size:13px;letter-spacing:0.14em;line-height:1.4;text-transform:uppercase;">
                Security code for ${escapeHtml(displayName)}
              </td>
            </tr>
            <tr>
              <td style="padding:0 18px 18px;">
                <div style="padding:18px;border-radius:18px;background:#10192d;border:1px solid rgba(148,163,184,0.12);text-align:center;">
                  <div style="margin:0 0 10px;color:#74839d;font-size:12px;letter-spacing:0.14em;line-height:1.4;text-transform:uppercase;">
                    One-time password
                  </div>
                  <div style="margin:0;color:#f8fbff;font-size:34px;font-weight:700;letter-spacing:0.28em;line-height:1.1;">
                    ${escapeHtml(otpCode)}
                  </div>
                  <div style="margin:12px 0 0;color:#9db0c8;font-size:13px;line-height:1.6;">
                    Expires in ${escapeHtml(String(expiresInMinutes))} minutes
                  </div>
                </div>
              </td>
            </tr>
          </table>
        </td>
      </tr>
      <tr>
        <td class="shell-padding" style="padding:0 32px 12px;">
          <div style="margin:0 0 14px;color:#f8fbff;font-size:22px;font-weight:700;line-height:1.2;">
            Login attempt details
          </div>
          <table role="presentation" width="100%" style="border-collapse:collapse;">
            <tr>
              <td style="padding:0 0 14px;">
                <table role="presentation" width="100%" style="border-collapse:collapse;border:1px solid rgba(148,163,184,0.12);border-radius:18px;background:#10192d;">
                  <tr>
                    <td style="padding:16px 18px;color:#d6e4f4;font-size:14px;line-height:1.8;">
                      <div><strong style="color:#f8fbff;">Device:</strong> ${escapeHtml(deviceSummary || deviceName || 'Unknown device')}</div>
                      <div><strong style="color:#f8fbff;">Device type:</strong> ${escapeHtml(deviceType || 'desktop')}</div>
                      <div><strong style="color:#f8fbff;">IP address:</strong> ${escapeHtml(ipAddress || 'Unknown')}</div>
                      <div><strong style="color:#f8fbff;">Security note:</strong> If this wasn’t you, reset your password immediately and contact support.</div>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    `,
    footerHtml: `
      <div style="color:#9db0c8;font-size:12px;line-height:1.8;">
        This code can be used only once and only from the device that started the login flow. Do not share this OTP with anyone.
      </div>
    `,
  });
};

const buildOtpEmailText = ({
  appName,
  user,
  otpCode,
  expiresInMinutes,
  ipAddress,
  browser,
  os,
  deviceName,
  deviceType,
}) => {
  const displayName = getDisplayName(user);
  return [
    `Hello ${displayName},`,
    '',
    `A new login attempt was detected for ${appName}.`,
    `OTP: ${otpCode}`,
    `Expires in: ${expiresInMinutes} minutes`,
    `Browser: ${browser || 'Unknown'}`,
    `Operating system: ${os || 'Unknown'}`,
    `Device: ${deviceName || 'Unknown device'} (${deviceType || 'desktop'})`,
    `IP address: ${ipAddress || 'Unknown'}`,
    '',
    'If this was not you, reset your password immediately and contact support.',
  ].join('\n');
};

const sendLoginOtpEmail = async (user, options = {}) => {
  if (!user?.email) {
    throw new Error('A user email address is required to send an OTP email.');
  }

  const appName = options.appName || getAppName();
  const expiresInMinutes = Math.max(Number(options.expiresInMinutes) || 5, 1);

  return sendMail({
    from: options.from || getEmailFrom(),
    to: user.email,
    subject: options.subject || `${appName} verification code: ${options.otpCode}`,
    html: buildOtpEmailTemplate({
      appName,
      user,
      otpCode: options.otpCode,
      expiresInMinutes,
      ipAddress: options.ipAddress,
      browser: options.browser,
      os: options.os,
      deviceName: options.deviceName,
      deviceType: options.deviceType,
    }),
    text: buildOtpEmailText({
      appName,
      user,
      otpCode: options.otpCode,
      expiresInMinutes,
      ipAddress: options.ipAddress,
      browser: options.browser,
      os: options.os,
      deviceName: options.deviceName,
      deviceType: options.deviceType,
    }),
  });
};

const sendWelcomeEmail = async (user, options = {}) => {
  if (!user?.email) {
    throw new Error('A user email address is required to send a welcome email.');
  }

  const appName = options.appName || getAppName();
  const baseUrl = options.baseUrl || getFrontendBaseUrl(options.req);
  const featureList = normalizeFeatureList(options.featureList);
  const dashboardUrl = joinUrl(baseUrl, options.dashboardPath || '/user/dashboard.html');
  const profileUrl = joinUrl(baseUrl, options.profilePath || options.dashboardPath || '/user/dashboard.html');
  const signInUrl = joinUrl(baseUrl, options.signInPath || '/index.html');
  const actionLabel = options.actionLabel || 'Explore Dashboard';

  return sendMail({
    from: options.from || getEmailFrom(),
    to: user.email,
    subject: options.subject || `Welcome to ${appName}`,
    html: buildWelcomeEmailTemplate({
      appName,
      accountEmail: user.email,
      actionLabel,
      dashboardUrl,
      featureList,
      profileUrl,
      signInUrl,
      user,
    }),
    text: buildWelcomeEmailText({
      appName,
      accountEmail: user.email,
      actionLabel,
      dashboardUrl,
      featureList,
      profileUrl,
      signInUrl,
      user,
    }),
  });
};

const getDashboardPathForRole = (role) => {
  if (role === 'admin') {
    return '/admin/dashboard.html';
  }

  if (role === 'manager') {
    return '/manager/dashboard.html';
  }

  return '/user/dashboard.html';
};

const buildSubscriptionUpgradeEmailTemplate = ({
  appName,
  user,
  planName,
  amount,
  currency,
  storageUpgradedToGb,
  activationDate,
  expiryDate,
  dashboardUrl,
}) => {
  const supportEmail = getSupportEmail();
  const displayName = getDisplayName(user);

  return buildBrandedEmailShell({
    appName,
    preheader: `Your ${appName} subscription upgrade is now active.`,
    eyebrow: 'Subscription activated',
    title: 'Your upgrade is live',
    intro:
      `Hello ${displayName}, your payment has been verified and your upgraded storage plan is now active on ${appName}.`,
    supportEmail,
    bodyHtml: `
      <tr>
        <td class="shell-padding" style="padding:28px 32px 18px;">
          <table role="presentation" width="100%" style="border-collapse:collapse;border:1px solid rgba(110,169,255,0.16);border-radius:18px;background:#09101c;background:rgba(9,16,28,0.74);">
            <tr>
              <td style="padding:18px 18px 6px;color:#7dd3fc;font-size:13px;letter-spacing:0.14em;line-height:1.4;text-transform:uppercase;">
                Upgrade summary
              </td>
            </tr>
            <tr>
              <td style="padding:0 18px 18px;">
                <table role="presentation" width="100%" style="border-collapse:collapse;">
                  <tr>
                    <td class="stat-cell" style="width:50%;padding:0 12px 12px 0;vertical-align:top;">
                      <div style="padding:14px 16px;border:1px solid rgba(148,163,184,0.12);border-radius:16px;background:#10192d;">
                        <div style="margin:0 0 6px;color:#74839d;font-size:12px;letter-spacing:0.14em;line-height:1.4;text-transform:uppercase;">Plan</div>
                        <div style="margin:0;color:#f8fbff;font-size:16px;font-weight:700;line-height:1.4;">${escapeHtml(planName)}</div>
                      </div>
                    </td>
                    <td class="stat-cell" style="width:50%;padding:0 0 12px;vertical-align:top;">
                      <div style="padding:14px 16px;border:1px solid rgba(148,163,184,0.12);border-radius:16px;background:#10192d;">
                        <div style="margin:0 0 6px;color:#74839d;font-size:12px;letter-spacing:0.14em;line-height:1.4;text-transform:uppercase;">Amount paid</div>
                        <div style="margin:0;color:#f8fbff;font-size:16px;font-weight:700;line-height:1.4;">${escapeHtml(new Intl.NumberFormat('en-IN', { style: 'currency', currency: currency || 'INR', maximumFractionDigits: 0 }).format(Number(amount || 0)))}</div>
                      </div>
                    </td>
                  </tr>
                  <tr>
                    <td class="stat-cell" style="width:50%;padding:0 12px 0 0;vertical-align:top;">
                      <div style="padding:14px 16px;border:1px solid rgba(148,163,184,0.12);border-radius:16px;background:#10192d;">
                        <div style="margin:0 0 6px;color:#74839d;font-size:12px;letter-spacing:0.14em;line-height:1.4;text-transform:uppercase;">Storage upgraded</div>
                        <div style="margin:0;color:#f8fbff;font-size:16px;font-weight:700;line-height:1.4;">${escapeHtml(`${Number(storageUpgradedToGb || 0)} GB total`)}</div>
                      </div>
                    </td>
                    <td class="stat-cell" style="width:50%;padding:0;vertical-align:top;">
                      <div style="padding:14px 16px;border:1px solid rgba(148,163,184,0.12);border-radius:16px;background:#10192d;">
                        <div style="margin:0 0 6px;color:#74839d;font-size:12px;letter-spacing:0.14em;line-height:1.4;text-transform:uppercase;">Activation date</div>
                        <div style="margin:0;color:#f8fbff;font-size:16px;font-weight:700;line-height:1.4;">${escapeHtml(new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(activationDate || Date.now())))}</div>
                      </div>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
          </table>
        </td>
      </tr>
      <tr>
        <td class="shell-padding" style="padding:0 32px 18px;">
          <table role="presentation" width="100%" style="border-collapse:collapse;border:1px solid rgba(148,163,184,0.12);border-radius:18px;background:#10192d;">
            <tr>
              <td style="padding:18px;color:#d6e4f4;font-size:14px;line-height:1.8;">
                <div><strong style="color:#f8fbff;">Username:</strong> ${escapeHtml(user?.username || displayName)}</div>
                <div><strong style="color:#f8fbff;">Plan purchased:</strong> ${escapeHtml(planName)}</div>
                <div><strong style="color:#f8fbff;">Amount paid:</strong> ${escapeHtml(new Intl.NumberFormat('en-IN', { style: 'currency', currency: currency || 'INR', maximumFractionDigits: 0 }).format(Number(amount || 0)))}</div>
                <div><strong style="color:#f8fbff;">Storage upgraded:</strong> ${escapeHtml(`${Number(storageUpgradedToGb || 0)} GB total`)}</div>
                <div><strong style="color:#f8fbff;">Activation date:</strong> ${escapeHtml(new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(activationDate || Date.now())))}</div>
                <div><strong style="color:#f8fbff;">Expiry date:</strong> ${escapeHtml(expiryDate ? new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(expiryDate)) : 'No expiry')}</div>
              </td>
            </tr>
          </table>
        </td>
      </tr>
      <tr>
        <td class="shell-padding" style="padding:0 32px 18px;">
          <a class="action-button" href="${escapeHtml(dashboardUrl)}" style="display:inline-block;padding:14px 24px;border-radius:999px;background:#5cc7ff;background-image:linear-gradient(135deg, #5cc7ff, #1c99ff);color:#02131d;text-decoration:none;font-size:15px;font-weight:700;line-height:1.2;">
            Open Dashboard
          </a>
        </td>
      </tr>
    `,
    footerHtml: `
      <div style="color:#9db0c8;font-size:12px;line-height:1.8;">
        You are receiving this message because your payment was reviewed and the related subscription upgrade for
        <strong style="color:#f8fbff;">${escapeHtml(user?.email || '')}</strong> was activated successfully.
      </div>
    `,
  });
};

const buildSubscriptionUpgradeEmailText = ({
  appName,
  user,
  planName,
  amount,
  currency,
  storageUpgradedToGb,
  activationDate,
  expiryDate,
  dashboardUrl,
}) => [
  `Hello ${getDisplayName(user)},`,
  '',
  `Your ${appName} payment has been verified and your upgraded subscription is now active.`,
  '',
  `Username: ${user?.username || getDisplayName(user)}`,
  `Plan purchased: ${planName}`,
  `Amount paid: ${new Intl.NumberFormat('en-IN', { style: 'currency', currency: currency || 'INR', maximumFractionDigits: 0 }).format(Number(amount || 0))}`,
  `Storage upgraded: ${Number(storageUpgradedToGb || 0)} GB total`,
  `Activation date: ${new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(activationDate || Date.now()))}`,
  `Expiry date: ${expiryDate ? new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(expiryDate)) : 'No expiry'}`,
  '',
  `Open dashboard: ${dashboardUrl}`,
].join('\n');

const sendSubscriptionUpgradeEmail = async (user, options = {}) => {
  if (!user?.email) {
    throw new Error('A user email address is required to send a subscription upgrade email.');
  }

  const appName = options.appName || getAppName();
  const baseUrl = options.baseUrl || getFrontendBaseUrl(options.req);
  const dashboardUrl = joinUrl(baseUrl, options.dashboardPath || getDashboardPathForRole(options.role || user.role));

  return sendMail({
    from: options.from || getEmailFrom(),
    to: user.email,
    subject: options.subject || `${appName} subscription activated`,
    html: buildSubscriptionUpgradeEmailTemplate({
      appName,
      user,
      planName: options.planName || 'Plan upgrade',
      amount: options.amount || 0,
      currency: options.currency || 'INR',
      storageUpgradedToGb: options.storageUpgradedToGb || 0,
      activationDate: options.activationDate,
      expiryDate: options.expiryDate,
      dashboardUrl,
    }),
    text: buildSubscriptionUpgradeEmailText({
      appName,
      user,
      planName: options.planName || 'Plan upgrade',
      amount: options.amount || 0,
      currency: options.currency || 'INR',
      storageUpgradedToGb: options.storageUpgradedToGb || 0,
      activationDate: options.activationDate,
      expiryDate: options.expiryDate,
      dashboardUrl,
    }),
  });
};

module.exports = {
  createTransporter,
  getAppName,
  getEmailFrom,
  getFrontendBaseUrl,
  getMailerConfig,
  sendLoginOtpEmail,
  sendMail,
  sendSubscriptionUpgradeEmail,
  sendWelcomeEmail,
};
