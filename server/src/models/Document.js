const mongoose = require('mongoose');

const documentSchema = new mongoose.Schema({
  id: {
    type: String,
    required: true,
    unique: true,
  },
  title: {
    type: String,
    default: 'Untitled Document',
  },
  content: {
    type: String,
    default: '',
  },
  version: {
    type: Number,
    default: 0,
  },
  owner: {
    type: String,
    required: true,
  },
  collaborators: [{
    userId: { type: String },
    permission: { type: String, enum: ['read', 'comment', 'write', 'admin'], default: 'read' },
  }],
  createdAt: {
    type: Date,
    default: Date.now,
  },
  updatedAt: {
    type: Date,
    default: Date.now,
  },
});

module.exports = mongoose.model('Document', documentSchema);
