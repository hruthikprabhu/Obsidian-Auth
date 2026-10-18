const mongoose = require('mongoose');
const path = require('path');

const fileSchema = new mongoose.Schema({
  fileName: {
    type: String,
    trim: true,
  },
  filename: {
    type:     String,
    trim: true,
  },
  storedName: {
    type: String,
    trim: true,
  },
  originalName: {
    type:     String,
    required: true
  },
  description: {
    type: String,
    default: ''
  },
  fileSize: {
    type: Number,
    default: 0
  },
  fileType: {
    type: String,
    default: ''
  },
  mimeType: {
    type: String,
    default: ''
  },
  storageProvider: {
    type: String,
    enum: ['local', 's3'],
    default: 'local',
  },
  storageKey: {
    type: String,
    trim: true,
    default: '',
  },
  storageBucket: {
    type: String,
    trim: true,
    default: '',
  },
  storageRegion: {
    type: String,
    trim: true,
    default: '',
  },
  storageFolder: {
    type: String,
    trim: true,
    default: '',
  },
  publicUrl: {
    type: String,
    trim: true,
    default: '',
  },
  etag: {
    type: String,
    trim: true,
    default: '',
  },
  uploadedBy: {
    type:     mongoose.Schema.Types.ObjectId,
    required: true
  },
  role: {
    type: String,
    enum: ['admin', 'manager', 'user'],
    default: 'user'
  },
  uploaderName: {
    type:    String,
    default: ''
  },
  uploaderEmail: {
    type: String,
    default: ''
  },
  uploaderRole: {
    type: String,
    enum: ['admin', 'manager', 'user'],
    default: 'user'
  },
  managerId: {
    type:    mongoose.Schema.Types.ObjectId,
    ref:     'User',
    default: null
  },
  visibility: {
    type: String,
    enum: ['private', 'manager', 'user'],
    default: 'private'
  },
  assignedTo: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },
  visibleTo: {
    type: [mongoose.Schema.Types.ObjectId],
    ref: 'User',
    default: []
  },
  isSuspicious: {
    type:    Boolean,
    default: false
  },
  isBlocked: {
    type:    Boolean,
    default: false
  },
  threatScore: {
    type: Number,
    default: 0,
    min: 0,
    max: 100,
  },
  riskLevel: {
    type: String,
    enum: ['SAFE', 'MEDIUM RISK', 'HIGH RISK'],
    default: 'SAFE',
  },
  scanStatus: {
    type: String,
    default: 'passed',
  },
  scanResultSummary: {
    type: String,
    default: '',
  },
  size: {
    type: Number,
    default: 0
  },
  createdAt: {
    type: Date,
    default: Date.now
  },
  uploadedAt: {
    type:    Date,
    default: Date.now
  }
});

fileSchema.pre('validate', function hydrateFileAliases(next) {
  if (!this.fileName) {
    this.fileName = this.originalName || this.filename || this.storedName || 'Untitled';
  }

  if (!this.originalName) {
    this.originalName = this.fileName || this.filename || this.storedName || 'Untitled';
  }

  if (!this.storedName) {
    this.storedName = this.filename || '';
  }

  if (!this.filename) {
    this.filename = this.storedName || '';
  }

  if (!this.role) {
    this.role = this.uploaderRole || 'user';
  }

  if (!this.uploaderRole) {
    this.uploaderRole = this.role || 'user';
  }

  if (!this.fileSize && this.size) {
    this.fileSize = this.size;
  }

  if (!this.size && this.fileSize) {
    this.size = this.fileSize;
  }

  if (!this.fileType) {
    const extension = path.extname(this.originalName || this.fileName || '').replace('.', '');
    this.fileType = extension || 'file';
  }

  if (!this.storageProvider) {
    this.storageProvider = this.storageKey ? 's3' : 'local';
  }

  if (!this.storageFolder && this.storageKey) {
    this.storageFolder = String(this.storageKey).split('/')[0] || '';
  }

  if (!this.createdAt) {
    this.createdAt = this.uploadedAt || new Date();
  }

  if (!this.uploadedAt) {
    this.uploadedAt = this.createdAt || new Date();
  }

  return next();
});

fileSchema.index({ uploadedBy: 1, createdAt: -1 });
fileSchema.index({ managerId: 1, createdAt: -1 });
fileSchema.index({ role: 1, createdAt: -1 });
fileSchema.index({ visibility: 1, createdAt: -1 });
fileSchema.index({ riskLevel: 1, createdAt: -1 });
fileSchema.index({ uploadedAt: -1 });

module.exports = mongoose.model('File', fileSchema);
