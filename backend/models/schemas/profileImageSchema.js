const mongoose = require('mongoose');

const profileImageSchema = new mongoose.Schema(
  {
    storageProvider: {
      type: String,
      enum: ['s3', 'local'],
      default: 's3',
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
    publicUrl: {
      type: String,
      trim: true,
      default: '',
    },
    originalName: {
      type: String,
      trim: true,
      default: '',
    },
    mimeType: {
      type: String,
      trim: true,
      default: '',
    },
    size: {
      type: Number,
      default: 0,
    },
    uploadedAt: {
      type: Date,
      default: Date.now,
    },
    etag: {
      type: String,
      trim: true,
      default: '',
    },
  },
  {
    _id: false,
  }
);

module.exports = profileImageSchema;
