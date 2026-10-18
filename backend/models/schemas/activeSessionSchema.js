const mongoose = require('mongoose');

const activeSessionSchema = new mongoose.Schema(
  {
    sidHash: {
      type: String,
      required: true,
      trim: true,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    lastSeenAt: {
      type: Date,
      default: Date.now,
    },
    ipAddress: {
      type: String,
      trim: true,
      default: '',
    },
    userAgent: {
      type: String,
      trim: true,
      default: '',
    },
    deviceFingerprint: {
      type: String,
      trim: true,
      default: '',
    },
    trustedDeviceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'TrustedDevice',
      default: null,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
  },
  {
    _id: false,
  }
);

module.exports = activeSessionSchema;
