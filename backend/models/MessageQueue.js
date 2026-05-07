const mongoose = require('mongoose');

const MessageQueueSchema = new mongoose.Schema({
  apiKeyId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'ApiKey',
    required: true
  },
  jobGroup: {
    type: String,
    required: true
  },
  toNumber: {
    type: String,
    required: true
  },
  messageBody: {
    type: String,
    required: true
  },
  mediaUrl: {
    type: String
  },
  mediaFilename: {
    type: String
  },
  status: {
    type: String,
    enum: ['pending', 'processing', 'sent', 'failed'],
    default: 'pending'
  },
  retryCount: {
    type: Number,
    default: 0
  },
  error: {
    type: String
  },
  sentAt: {
    type: Date
  }
}, { timestamps: true });

module.exports = mongoose.model('MessageQueue', MessageQueueSchema);
