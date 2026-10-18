const { EventEmitter } = require('events');

const emitter = new EventEmitter();
emitter.setMaxListeners(0);

const SECURITY_EVENT_NAME = 'security-event';

const publishSecurityEvent = (type, payload) => {
  emitter.emit(SECURITY_EVENT_NAME, {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
    type,
    payload,
    createdAt: new Date().toISOString(),
  });
};

const subscribeToSecurityEvents = (handler) => {
  emitter.on(SECURITY_EVENT_NAME, handler);
  return () => emitter.off(SECURITY_EVENT_NAME, handler);
};

module.exports = {
  publishSecurityEvent,
  subscribeToSecurityEvents,
};
