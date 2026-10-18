const mongoose = require('mongoose');

const userSubscriptionSchema = new mongoose.Schema(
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
    planId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SubscriptionPlan',
      required: true,
    },
    planCode: {
      type: String,
      required: true,
      trim: true,
    },
    planName: {
      type: String,
      required: true,
      trim: true,
    },
    category: {
      type: String,
      enum: ['free', 'addon', 'enterprise'],
      required: true,
    },
    billingCycle: {
      type: String,
      enum: ['free', 'monthly', 'yearly'],
      default: 'free',
    },
    status: {
      type: String,
      enum: ['active', 'expired', 'cancelled', 'pending'],
      default: 'active',
      index: true,
    },
    storageGb: {
      type: Number,
      required: true,
      min: 0,
    },
    uploadSpeedLabel: {
      type: String,
      trim: true,
      required: true,
    },
    currentPlan: {
      type: String,
      trim: true,
      default: '',
    },
    storageLimit: {
      type: Number,
      min: 0,
      default: 0,
    },
    uploadSpeed: {
      type: String,
      trim: true,
      default: '',
    },
    billingType: {
      type: String,
      enum: ['free', 'monthly', 'yearly'],
      default: 'free',
    },
    amount: {
      type: Number,
      default: 0,
      min: 0,
    },
    currency: {
      type: String,
      trim: true,
      default: 'INR',
    },
    priorityAccess: {
      type: Boolean,
      default: false,
    },
    source: {
      type: String,
      enum: ['migration', 'signup', 'upgrade', 'manual'],
      default: 'upgrade',
    },
    startsAt: {
      type: Date,
      default: Date.now,
    },
    startDate: {
      type: Date,
      default: Date.now,
    },
    expiresAt: {
      type: Date,
      default: null,
    },
    expiryDate: {
      type: Date,
      default: null,
    },
    activatedAt: {
      type: Date,
      default: Date.now,
    },
    cancelledAt: {
      type: Date,
      default: null,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    active: {
      type: Boolean,
      default: true,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

userSubscriptionSchema.index({ userId: 1, userModel: 1, status: 1, expiresAt: -1 });
userSubscriptionSchema.index({ planCode: 1, status: 1 });
userSubscriptionSchema.index({ userId: 1, userModel: 1, active: 1, expiryDate: -1 });
userSubscriptionSchema.index({ active: 1, status: 1, createdAt: -1 });

module.exports = mongoose.model('UserSubscription', userSubscriptionSchema);
