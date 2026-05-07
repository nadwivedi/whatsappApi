const MessageQueue = require('../models/MessageQueue');
const Session = require('../models/Session');
const { v4: uuidv4 } = require('uuid');

exports.sendMessages = async (req, res) => {
  const { messages } = req.body;
  if (!messages || !Array.isArray(messages)) {
    return res.status(400).json({ error: 'Expected a messages array: [{number, text}]' });
  }

  try {
    // Ensure they have at least one connected session before accepting jobs
    const connectedSessions = await Session.find({ apiKey: req.apiDoc._id, whatsappConnected: true });
    if (connectedSessions.length === 0) {
      return res.status(400).json({ error: 'No active WhatsApp sessions. Please call /add-session to scan a QR code first.' });
    }

    const jobGroup = uuidv4();
    const queueDocs = [];

    for (const msg of messages) {
      if (msg.number && (msg.text || msg.mediaUrl)) {
        queueDocs.push({
          apiKeyId: req.apiDoc._id,
          jobGroup,
          toNumber: msg.number,
          messageBody: msg.text || '',
          mediaUrl: msg.mediaUrl,
          mediaFilename: msg.mediaFilename
        });
      }
    }

    if (queueDocs.length > 0) {
      await MessageQueue.insertMany(queueDocs);
      return res.json({ success: true, jobId: jobGroup, count: queueDocs.length });
    } else {
      return res.status(400).json({ error: 'No valid messages provided' });
    }
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Internal server error' });
  }
};

exports.getJobStatus = async (req, res) => {
  try {
    const jobs = await MessageQueue.find({ jobGroup: req.params.jobId, apiKeyId: req.apiDoc._id })
      .select('toNumber messageBody status error sentAt');
    
    if (!jobs || jobs.length === 0) {
      return res.status(404).json({ error: 'Job not found or does not belong to this API key' });
    }
    
    const summary = {
      total: jobs.length,
      pending: jobs.filter(j => j.status === 'pending').length,
      processing: jobs.filter(j => j.status === 'processing').length,
      sent: jobs.filter(j => j.status === 'sent').length,
      failed: jobs.filter(j => j.status === 'failed').length,
      details: jobs
    };

    res.json(summary);
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
};

exports.getMessages = async (req, res) => {
  const { status, limit = 30, page = 1 } = req.query;
  const filter = { apiKeyId: req.apiDoc._id };
  
  const limitNum = parseInt(limit);
  const pageNum = parseInt(page);
  const skip = (pageNum - 1) * limitNum;

  if (status && ['pending', 'processing', 'sent', 'failed'].includes(status)) {
    filter.status = status;
  }

  try {
    const total = await MessageQueue.countDocuments(filter);
    const messages = await MessageQueue.find(filter)
      .sort({ createdAt: -1 })
      .limit(limitNum)
      .skip(skip);

    res.json({
      total,
      page: pageNum,
      pages: Math.ceil(total / limitNum),
      limit: limitNum,
      messages
    });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
};


