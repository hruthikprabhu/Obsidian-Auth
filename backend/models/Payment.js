const mongoose = require('mongoose');

const paymentSchema = new mongoose.Schema(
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
    subscriptionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'UserSubscription',
      default: null,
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
    planCategory: {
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
    priorityAccess: {
      type: Boolean,
      default: false,
    },
    amount: {
      type: Number,
      required: true,
      min: 0,
    },
    currency: {
      type: String,
      trim: true,
      default: 'INR',
    },
    billingCycle: {
      type: String,
      enum: ['free', 'monthly', 'yearly'],
      default: 'monthly',
    },
    status: {
      type: String,
      enum: ['pending', 'completed', 'failed', 'refunded', 'rejected'],
      default: 'pending',
    },
    provider: {
      type: String,
      enum: ['internal', 'manual'],
      default: 'manual',
    },
    paymentMethod: {
      type: String,
      trim: true,
      default: 'manual',
    },
    requestToken: {
      type: String,
      trim: true,
      default: '',
    },
    transactionReference: {
      type: String,
      trim: true,
      default: '',
    },
    submittedAt: {
      type: Date,
      default: Date.now,
    },
    paidAt: {
      type: Date,
      default: Date.now,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
    verifiedById: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    verifiedByModel: {
      type: String,
      enum: ['User', 'Admin', ''],
      default: '',
    },
    verifiedByRole: {
      type: String,
      enum: ['admin', 'manager', 'user', ''],
      default: '',
    },
    verificationNotes: {
      type: String,
      trim: true,
      default: '',
    },
    rejectionReason: {
      type: String,
      trim: true,
      default: '',
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: true,
  }
);

paymentSchema.index({ userId: 1, userModel: 1, paidAt: -1 });
paymentSchema.index({ subscriptionId: 1 });
paymentSchema.index({ requestToken: 1 }, {
  unique: true,
  partialFilterExpression: {
    requestToken: { $type: 'string', $gt: '' },
  },
});
paymentSchema.index({ transactionReference: 1 }, {
  unique: true,
  partialFilterExpression: {
    transactionReference: { $type: 'string', $gt: '' },
  },
});
paymentSchema.index({ status: 1, createdAt: -1 });
paymentSchema.index({ userId: 1, userModel: 1, planCode: 1, billingCycle: 1, status: 1 });

module.exports = mongoose.model('Payment', paymentSchema);
