const Session = require('../models/Session');
const { requestQrForNewSession } = require('../services/whatsappManager');

exports.addSession = async (req, res) => {
  try {
    const response = await requestQrForNewSession(req.apiDoc);
    if (response && response.success) {
      return res.json({
          success: true,
          sessionId: response.sessionId,
          qr: response.qr,
          message: "Please scan this QR code to connect the session."
      });
    }
    return res.status(500).json({ error: 'Failed to generate QR' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  }
};

exports.getSessions = async (req, res) => {
  try {
    const sessions = await Session.find({ apiKey: req.apiDoc._id });
    const activeSessions = sessions.map(s => ({
        sessionId: s.sessionId,
        connected: s.whatsappConnected,
        number: s.whatsappNumber,
        connectedAt: s.connectedAt,
        dailyLimit: s.dailyLimit,
        hourlyLimit: s.hourlyLimit,
        sentToday: s.sentToday,
        sentThisHour: s.sentThisHour,
        hourlyResetAt: s.hourlyResetAt,
        dailyResetAt: s.dailyResetAt
    }));


    
    res.json({
        organization: req.apiDoc.organizationName,
        totalSessions: activeSessions.length,
        connectedSessions: activeSessions.filter(s => s.connected).length,
        sessions: activeSessions
    });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
};

exports.updateSessionLimits = async (req, res) => {
  const { sessionId } = req.params;
  const { dailyLimit, hourlyLimit } = req.body;

  try {
    const session = await Session.findOneAndUpdate(
      { sessionId },
      { dailyLimit, hourlyLimit },
      { new: true }
    );

    if (!session) {
      return res.status(404).json({ error: 'Session not found' });
    }

    res.json(session);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update session limits' });
  }
};

exports.deleteSession = async (req, res) => {
  const { sessionId } = req.params;
  try {
    const { logoutSession } = require('../services/whatsappManager');
    await logoutSession(sessionId);
    res.json({ success: true, message: 'Session deleted successfully' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete session' });
  }
};

exports.reconnectSession = async (req, res) => {
  const { sessionId } = req.params;
  try {
    const { initializeClient } = require('../services/whatsappManager');
    
    // Use initializeClient to get a new QR for this existing session
    const response = await new Promise((resolve) => {
        initializeClient(sessionId, (resp) => {
            resolve(resp);
        }).catch(err => {
            console.error(`Reconnect Init Error:`, err);
            resolve(null);
        });
    });

    if (response && response.success) {
        return res.json({
            success: true,
            sessionId,
            qr: response.qr,
            message: response.qr ? "Scan this QR to reconnect." : "Session already connected."
        });
    }
    res.status(500).json({ error: 'Failed to reconnect' });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
};

exports.getSessionStatus = async (req, res) => {
    const { sessionId } = req.params;
    try {
        const session = await Session.findOne({ sessionId, apiKey: req.apiDoc._id });
        if (!session) {
            return res.status(404).json({ error: 'Session not found' });
        }
        res.json({
            sessionId: session.sessionId,
            connected: session.whatsappConnected,
            number: session.whatsappNumber
        });
    } catch (err) {
        res.status(500).json({ error: 'Internal server error' });
    }
};


