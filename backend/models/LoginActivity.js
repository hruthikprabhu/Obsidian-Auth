const mongoose = require('mongoose');

const loginActivitySchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      required: false,
      ref: 'User',
    },
    role: {
      type: String,
      enum: ['admin', 'manager', 'user', 'unknown'],
      default: 'unknown',
    },
    userModel: {
      type: String,
      enum: ['User', 'Admin'],
      default: 'User',
    },
    name: {
      type: String,
      trim: true,
    },
    email: {
      type: String,
      lowercase: true,
      trim: true,
    },
    username: {
      type: String,
      trim: true,
    },
    identifier: {
      type: String,
      trim: true,
    },
    ipAddress: {
      type: String,
      required: true,
      trim: true,
    },
    deviceInfo: {
      type: String,
      trim: true,
    },
    userAgent: {
      type: String,
      trim: true,
    },
    deviceName: {
      type: String,
      trim: true,
    },
    browser: {
      type: String,
      trim: true,
    },
    os: {
      type: String,
      trim: true,
    },
    deviceType: {
      type: String,
      trim: true,
    },
    loginStatus: {
      type: String,
      enum: ['success', 'failed', 'blocked', 'otp_required'],
    },
    alertType: {
      type: String,
    },
    trustedDevice: {
      type: Boolean,
      default: false,
    },
    suspicious: {
      type: Boolean,
      default: false,
    },
    timestamp: {
      type: Date,
      default: Date.now,
    },
    device: {
      type: String,
      trim: true,
    },
    activityType: {
      type: String,
      enum: ['login', 'request'],
      default: 'login',
    },
    requestPath: {
      type: String,
      trim: true,
    },
    requestMethod: {
      type: String,
      trim: true,
    },
    status: {
      type: String,
      enum: ['success', 'failed', 'blocked', 'otp_required'],
      required: true,
    },
    loginAt: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: true }
);

loginActivitySchema.index({ userId: 1, loginAt: -1 });
loginActivitySchema.index({ loginAt: -1 });
loginActivitySchema.index({ status: 1, loginAt: -1 });
loginActivitySchema.index({ ipAddress: 1, loginAt: -1 });
loginActivitySchema.index({ role: 1, loginAt: -1 });
loginActivitySchema.index({ deviceType: 1, loginAt: -1 });

const LoginActivity = mongoose.model('LoginActivity', loginActivitySchema);

module.exports = LoginActivity;
