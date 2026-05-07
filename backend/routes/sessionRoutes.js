const express = require('express');
const router = express.Router();
const sessionController = require('../controllers/sessionController');
const verifyApiKey = require('../middleware/apiAuth');

// Protected by API Key middleware
router.use(verifyApiKey);

router.post('/add', sessionController.addSession);
router.get('/', sessionController.getSessions);
router.patch('/:sessionId/limits', sessionController.updateSessionLimits);
router.delete('/:sessionId', sessionController.deleteSession);
router.post('/:sessionId/reconnect', sessionController.reconnectSession);
router.get('/:sessionId/status', sessionController.getSessionStatus);


module.exports = router;
