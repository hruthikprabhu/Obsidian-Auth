const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const profileImageSchema = require('./schemas/profileImageSchema');
const activeSessionSchema = require('./schemas/activeSessionSchema');

const adminSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
  },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
  },
  password: {
    type: String,
    required: true,
    minlength: 6,
    select: false,
  },
  passwordChangedAt: {
    type: Date,
    default: null,
  },
  passwordResetTokenHash: {
    type: String,
    select: false,
  },
  passwordResetExpiresAt: {
    type: Date,
    select: false,
  },
  passwordResetRequestedAt: {
    type: Date,
    select: false,
  },
  role: {
    type: String,
    default: 'admin',
  },
  isBlocked: {
    type: Boolean,
    default: false,
  },
  failedAttempts: {
    type: Number,
    default: 0,
  },
  profileImage: {
    type: profileImageSchema,
    default: null,
  },
  activeSessions: {
    type: [activeSessionSchema],
    default: [],
    select: false,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

adminSchema.pre('save', async function preSave(next) {
  if (!this.isModified('password')) {
    return next();
  }

  try {
    const salt = await bcrypt.genSalt(10);
    this.password = await bcrypt.hash(this.password, salt);
    return next();
  } catch (error) {
    return next(error);
  }
});

adminSchema.index({ createdAt: -1 });

const Admin = mongoose.model('Admin', adminSchema);

module.exports = Admin;
