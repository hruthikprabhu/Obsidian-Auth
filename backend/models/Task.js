const mongoose = require('mongoose');

const taskSchema = new mongoose.Schema(
  {
    // For user-created tasks (own tasks)
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    // For manager-assigned tasks
    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    assignedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      trim: true,
      default: '',
    },
    status: {
      type: String,
      enum: ['pending', 'completed', 'approved'],
      default: 'pending',
    },
    priority: {
      type: String,
      enum: ['low', 'medium', 'high'],
      default: 'medium',
    },
    dueDate: {
      type: Date,
      default: null,
    },
    completedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Index for faster queries
taskSchema.index({ assignedTo: 1, status: 1 });
taskSchema.index({ assignedBy: 1, status: 1 });
taskSchema.index({ userId: 1, status: 1 });
taskSchema.index({ createdAt: -1 });
taskSchema.index({ status: 1, dueDate: 1, createdAt: -1 });

const Task = mongoose.model('Task', taskSchema);

module.exports = Task;
