const mongoose = require('mongoose');

const versionHistorySchema = new mongoose.Schema({
  documentId: {
    type: String,
    required: true,
    index: true,
  },
  version: {
    type: Number,
    required: true,
  },
  content: {
    type: String,
    required: true,
  },
  userId: {
    type: String,
    required: true,
  },
  timestamp: {
    type: Date,
    default: Date.now,
  },
  description: {
    type: String,
    default: '',
  },
});

versionHistorySchema.index({ documentId: 1, version: 1 }, { unique: true });

module.exports = mongoose.model('VersionHistory', versionHistorySchema);
