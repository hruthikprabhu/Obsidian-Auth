const mongoose = require('mongoose');

const securityAlertSchema = new mongoose.Schema({
  title: {
    type: String,
    required: true,
    trim: true,
  },
  severity: {
    type: String,
    enum: ['Low', 'Medium', 'High', 'Critical'],
    default: 'Low',
    index: true,
  },
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    required: true,
    index: true,
  },
  managerId: {
    type: mongoose.Schema.Types.ObjectId,
    default: null,
    index: true,
  },
  alertType: {
    type: String,
    required: true,
    trim: true,
    index: true,
  },
  description: {
    type: String,
    default: '',
    trim: true,
  },
  threatLogId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'ThreatLog',
    default: null,
  },
  resolved: {
    type: Boolean,
    default: false,
    index: true,
  },
  metadata: {
    type: mongoose.Schema.Types.Mixed,
    default: {},
  },
  createdAt: {
    type: Date,
    default: Date.now,
    index: true,
  },
});

securityAlertSchema.index({ createdAt: -1, resolved: 1, severity: 1 });
securityAlertSchema.index({ userId: 1, createdAt: -1 });
securityAlertSchema.index({ alertType: 1, createdAt: -1 });

module.exports = mongoose.model('SecurityAlert', securityAlertSchema);
