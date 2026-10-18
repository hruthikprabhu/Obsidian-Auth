const mongoose = require('mongoose');

const threatLogSchema = new mongoose.Schema({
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
  userRole: {
    type: String,
    enum: ['admin', 'manager', 'user'],
    default: 'user',
    index: true,
  },
  userName: {
    type: String,
    default: '',
    trim: true,
  },
  userEmail: {
    type: String,
    default: '',
    trim: true,
  },
  fileId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'File',
    default: null,
  },
  fileName: {
    type: String,
    default: '',
    trim: true,
  },
  originalName: {
    type: String,
    default: '',
    trim: true,
  },
  fileType: {
    type: String,
    default: '',
    trim: true,
  },
  mimeType: {
    type: String,
    default: '',
    trim: true,
  },
  ipAddress: {
    type: String,
    default: '',
    trim: true,
  },
  threatScore: {
    type: Number,
    default: 0,
    min: 0,
    max: 100,
    index: true,
  },
  riskLevel: {
    type: String,
    enum: ['SAFE', 'MEDIUM RISK', 'HIGH RISK'],
    default: 'SAFE',
    index: true,
  },
  detectionReason: {
    type: String,
    default: '',
    trim: true,
  },
  attackTypes: {
    type: [String],
    default: [],
  },
  malwareDetected: {
    type: Boolean,
    default: false,
    index: true,
  },
  suspiciousLink: {
    type: Boolean,
    default: false,
  },
  uploadBlocked: {
    type: Boolean,
    default: false,
    index: true,
  },
  scanStatus: {
    type: String,
    default: 'pending',
    trim: true,
  },
  scanResult: {
    type: mongoose.Schema.Types.Mixed,
    default: {},
  },
  fileHash: {
    type: String,
    default: '',
    trim: true,
    index: true,
  },
  createdAt: {
    type: Date,
    default: Date.now,
    index: true,
  },
});

threatLogSchema.index({ createdAt: -1, uploadBlocked: 1 });
threatLogSchema.index({ userId: 1, createdAt: -1 });
threatLogSchema.index({ managerId: 1, createdAt: -1 });

module.exports = mongoose.model('ThreatLog', threatLogSchema);
