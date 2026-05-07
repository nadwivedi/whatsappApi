const ApiKey = require('../models/ApiKey');

const verifyApiKey = async (req, res, next) => {
  const authHeader = req.headers['x-api-key'] || req.headers['authorization'];
  let keyStr = null;

  if (authHeader && authHeader.startsWith('Bearer ')) {
    keyStr = authHeader.split(' ')[1];
  } else if (authHeader) {
    keyStr = authHeader;
  }

  if (!keyStr) {
    return res.status(401).json({ error: 'API key is missing' });
  }

  try {
    const apiDoc = await ApiKey.findOne({ key: keyStr, isActive: true });
    if (!apiDoc) {
      return res.status(401).json({ error: 'Invalid or inactive API key' });
    }
    
    if (apiDoc.validUpto && new Date() > new Date(apiDoc.validUpto)) {
      return res.status(401).json({ error: 'API key has expired' });
    }
    
    req.apiDoc = apiDoc;
    next();
  } catch (error) {
    console.error("API Auth Error", error);
    res.status(500).json({ error: 'Internal server error during authentication' });
  }
};

module.exports = verifyApiKey;
