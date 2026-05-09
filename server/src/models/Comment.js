const mongoose = require('mongoose');

const commentSchema = new mongoose.Schema({
  id: {
    type: String,
    required: true,
    unique: true,
  },
  documentId: {
    type: String,
    required: true,
    index: true,
  },
  userId: {
    type: String,
    required: true,
  },
  userName: {
    type: String,
    required: true,
  },
  content: {
    type: String,
    required: true,
  },
  selectionStart: {
    type: Number,
  },
  selectionEnd: {
    type: Number,
  },
  selectedText: {
    type: String,
    default: '',
  },
  isResolved: {
    type: Boolean,
    default: false,
  },
  resolvedBy: {
    type: String,
  },
  resolvedAt: {
    type: Date,
  },
  replies: [{
    id: { type: String },
    userId: { type: String },
    userName: { type: String },
    content: { type: String },
    createdAt: { type: Date, default: Date.now },
  }],
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

module.exports = mongoose.model('Comment', commentSchema);
