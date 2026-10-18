const SecurityAlert = require('../models/SecurityAlert');
const { subscribeToSecurityEvents } = require('../services/securityEventStream');
const {
  buildScope,
  getThreatAnalytics,
  getThreatHistoryForRole,
} = require('../services/threatAnalyticsService');

const sendSseEvent = (res, eventName, payload) => {
  res.write(`event: ${eventName}\n`);
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
};

const streamThreatEvents = (scopeResolver) => async (req, res, next) => {
  try {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    sendSseEvent(res, 'connected', {
      message: 'Threat analytics stream connected.',
      scope: req.user.role,
      createdAt: new Date().toISOString(),
    });

    const scope = scopeResolver(req.user);
    const unsubscribe = subscribeToSecurityEvents((event) => {
      const payloadUserId = String(event.payload?.userId || '');
      const payloadManagerId = String(event.payload?.managerId || '');
      const currentUserId = String(req.user.id || req.user._id || '');

      if (req.user.role === 'admin') {
        sendSseEvent(res, event.type, event.payload);
        return;
      }

      if (req.user.role === 'manager') {
        if (payloadManagerId === currentUserId || payloadUserId === currentUserId) {
          sendSseEvent(res, event.type, event.payload);
        }
        return;
      }

      if (payloadUserId === currentUserId) {
        sendSseEvent(res, event.type, event.payload);
      }
    });

    const heartbeat = setInterval(() => {
      res.write(': heartbeat\n\n');
    }, 25_000);

    req.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
      res.end();
    });
  } catch (error) {
    return next(error);
  }
};

const getScopedThreatAnalytics = async (req, res, next) => {
  try {
    const analytics = await getThreatAnalytics(req.user);
    return res.status(200).json({
      success: true,
      analytics,
    });
  } catch (error) {
    return next(error);
  }
};

const getScopedThreatHistory = async (req, res, next) => {
  try {
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
    const history = await getThreatHistoryForRole(req.user, { limit });
    return res.status(200).json({
      success: true,
      ...history,
    });
  } catch (error) {
    return next(error);
  }
};

const resolveSecurityAlert = async (req, res, next) => {
  try {
    const alert = await SecurityAlert.findById(req.params.id);
    if (!alert) {
      return res.status(404).json({
        success: false,
        message: 'Security alert not found.',
      });
    }

    alert.resolved = true;
    await alert.save();

    return res.status(200).json({
      success: true,
      message: 'Security alert marked as resolved.',
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  getScopedThreatAnalytics,
  getScopedThreatHistory,
  resolveSecurityAlert,
  streamThreatEvents: streamThreatEvents(buildScope),
};
