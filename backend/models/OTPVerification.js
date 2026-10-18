const mongoose = require('mongoose');

const otpVerificationSchema = new mongoose.Schema(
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
    hashedOtp: {
      type: String,
      required: true,
      trim: true,
      select: false,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    attempts: {
      type: Number,
      default: 0,
    },
    ipAddress: {
      type: String,
      trim: true,
      default: '',
    },
    deviceFingerprint: {
      type: String,
      required: true,
      trim: true,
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
    rememberRequested: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

otpVerificationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
otpVerificationSchema.index({ userId: 1, userModel: 1, createdAt: -1 });
otpVerificationSchema.index({ createdAt: -1, attempts: 1 });

module.exports = mongoose.model('OTPVerification', otpVerificationSchema);
