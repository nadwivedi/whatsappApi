const mongoose = require('mongoose');

const SessionSchema = new mongoose.Schema({
  apiKey: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'ApiKey',
    required: true
  },
  sessionId: {
    type: String,
    required: true,
    unique: true
  },
  whatsappConnected: {
    type: Boolean,
    default: false
  },
  whatsappNumber: {
    type: String,
    default: null
  },
  connectedAt: {
    type: Date,
    default: null
  },
  // Rate Limiting & Tracking
  dailyLimit: {
    type: Number,
    default: 50
  },
  hourlyLimit: {
    type: Number,
    default: 10
  },

  sentToday: {
    type: Number,
    default: 0
  },
  sentThisHour: {
    type: Number,
    default: 0
  },
  lastSentAt: {
    type: Date,
    default: null
  },
  hourlyResetAt: {
    type: Date,
    default: null
  },
  dailyResetAt: {
    type: Date,
    default: null
  }
}, { timestamps: true });



module.exports = mongoose.model('Session', SessionSchema);
