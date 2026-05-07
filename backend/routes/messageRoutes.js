const express = require('express');
const router = express.Router();
const messageController = require('../controllers/messageController');
const verifyApiKey = require('../middleware/apiAuth');

// Protected by API Key middleware
router.use(verifyApiKey);

router.post('/send', messageController.sendMessages);
router.get('/status/:jobId', messageController.getJobStatus);
router.get('/', messageController.getMessages);


module.exports = router;
