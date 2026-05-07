const mongoose = require('mongoose');
const { v4: uuidv4 } = require('uuid');

const ApiKeySchema = new mongoose.Schema({
  key: {
    type: String,
    required: true,
    unique: true,
    default: () => uuidv4()
  },
  organizationName: {
    type: String,
    required: true
  },
  isActive: {
    type: Boolean,
    default: true
  },
  validUpto: {
    type: Date,
    default: null
  }
}, { timestamps: true });

module.exports = mongoose.model('ApiKey', ApiKeySchema);

