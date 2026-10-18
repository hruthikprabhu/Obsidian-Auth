const mongoose = require('mongoose');

const subscriptionPlanSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      trim: true,
      default: '',
    },
    category: {
      type: String,
      enum: ['free', 'addon', 'enterprise'],
      required: true,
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
    monthlyPrice: {
      type: Number,
      default: 0,
      min: 0,
    },
    yearlyPrice: {
      type: Number,
      default: 0,
      min: 0,
    },
    currency: {
      type: String,
      trim: true,
      default: 'INR',
    },
    roleEligibility: {
      type: [String],
      enum: ['admin', 'manager', 'user'],
      default: ['user'],
    },
    features: {
      type: [String],
      default: [],
    },
    isDefaultRolePlan: {
      type: Boolean,
      default: false,
    },
    isPublic: {
      type: Boolean,
      default: true,
    },
    priorityAccess: {
      type: Boolean,
      default: false,
    },
    sortOrder: {
      type: Number,
      default: 0,
    },
    active: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

subscriptionPlanSchema.index({ active: 1, category: 1, sortOrder: 1 });

module.exports = mongoose.model('SubscriptionPlan', subscriptionPlanSchema);
