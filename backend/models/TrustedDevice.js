const mongoose = require('mongoose');

const trustedDeviceIpSchema = new mongoose.Schema(
  {
    ipAddress: {
      type: String,
      required: true,
      trim: true,
    },
    firstSeenAt: {
      type: Date,
      default: Date.now,
    },
    lastSeenAt: {
      type: Date,
      default: Date.now,
    },
    location: {
      type: String,
      trim: true,
      default: 'Unknown',
    },
  },
  {
    _id: false,
  }
);

const trustedDeviceSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      index: true,
    },
    userModel: {
      type: String,
      enum: ['User', 'Admin'],
      required: true,
      default: 'User',
    },
    role: {
      type: String,
      enum: ['admin', 'manager', 'user'],
      required: true,
    },
    deviceFingerprint: {
      type: String,
      required: true,
      trim: true,
    },
    deviceToken: {
      type: String,
      required: true,
      trim: true,
      select: false,
    },
    browser: {
      type: String,
      trim: true,
      default: 'Unknown',
    },
    os: {
      type: String,
      trim: true,
      default: 'Unknown',
    },
    deviceName: {
      type: String,
      trim: true,
      default: 'Unknown device',
    },
    deviceType: {
      type: String,
      trim: true,
      default: 'desktop',
    },
    userAgent: {
      type: String,
      trim: true,
      default: '',
    },
    ipAddress: {
      type: String,
      trim: true,
      default: '',
    },
    ipHistory: {
      type: [trustedDeviceIpSchema],
      default: [],
    },
    trusted: {
      type: Boolean,
      default: false,
      index: true,
    },
    firstLogin: {
      type: Date,
      default: Date.now,
    },
    lastLogin: {
      type: Date,
      default: Date.now,
    },
    lastActiveAt: {
      type: Date,
      default: Date.now,
    },
    suspiciousLoginCount: {
      type: Number,
      default: 0,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

trustedDeviceSchema.index(
  {
    userId: 1,
    userModel: 1,
    deviceFingerprint: 1,
  },
  {
    unique: true,
  }
);

trustedDeviceSchema.index({ userId: 1, trusted: 1, expiresAt: -1 });
trustedDeviceSchema.index({ expiresAt: 1 });
trustedDeviceSchema.index({ trusted: 1, revokedAt: 1, lastActiveAt: -1 });
trustedDeviceSchema.index({ deviceType: 1, trusted: 1, expiresAt: -1 });

module.exports = mongoose.model('TrustedDevice', trustedDeviceSchema);
