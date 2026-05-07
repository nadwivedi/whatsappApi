const ApiKey = require('../models/ApiKey');
const Session = require('../models/Session');
const { logoutAllSessionsForKey } = require('../services/whatsappManager');
const { v4: uuidv4 } = require('uuid');

exports.getKeys = async (req, res) => {
  try {
    const keys = await ApiKey.find().sort({ createdAt: -1 }).lean();
    
    // Attach sessions to each key for the frontend
    const keysWithSessions = await Promise.all(keys.map(async (key) => {
      const sessions = await Session.find({ apiKey: key._id });
      const sessionData = sessions.map(s => ({
        sessionId: s.sessionId,
        whatsappConnected: s.whatsappConnected,
        whatsappNumber: s.whatsappNumber,
        connectedAt: s.connectedAt,
        dailyLimit: s.dailyLimit,
        hourlyLimit: s.hourlyLimit,
        sentToday: s.sentToday,
        sentThisHour: s.sentThisHour,
        hourlyResetAt: s.hourlyResetAt,
        dailyResetAt: s.dailyResetAt
      }));

      return { ...key, sessions: sessionData };
    }));

    
    res.json(keysWithSessions);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch keys' });
  }
};

exports.createKey = async (req, res) => {
  const { organizationName, validUpto } = req.body;
  if (!organizationName) return res.status(400).json({ error: 'Organization name is required' });

  try {
    const newKey = new ApiKey({
      organizationName,
      validUpto: validUpto || null,
      key: uuidv4()
    });
    await newKey.save();
    res.json({ ...newKey._doc, sessions: [] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to create key' });
  }
};

exports.revokeKey = async (req, res) => {
  try {
    const apiDoc = await ApiKey.findById(req.params.id);
    if (!apiDoc) return res.status(404).json({ error: 'Key not found' });
    
    // Log out all whatsapp sessions if connected
    await logoutAllSessionsForKey(apiDoc._id);
    
    await ApiKey.findByIdAndDelete(req.params.id);
    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to delete key' });
  }
};

exports.toggleKeyStatus = async (req, res) => {
  try {
    const key = await ApiKey.findById(req.params.id);
    if (!key) return res.status(404).json({ error: 'Key not found' });
    
    key.isActive = !key.isActive;
    await key.save();
    
    // If deactivating, we should ideally disconnect sessions
    if (!key.isActive) {
        await logoutAllSessionsForKey(key._id);
    }
    
    res.json(key);
  } catch (err) {
    res.status(500).json({ error: 'Failed to toggle status' });
  }
};

exports.renewKey = async (req, res) => {
  const { validUpto } = req.body;
  try {
    const key = await ApiKey.findByIdAndUpdate(
      req.params.id,
      { validUpto },
      { new: true }
    );
    if (!key) return res.status(404).json({ error: 'Key not found' });
    res.json(key);
  } catch (err) {
    res.status(500).json({ error: 'Failed to renew key' });
  }
};

