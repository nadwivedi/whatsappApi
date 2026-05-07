const express = require('express');
const router = express.Router();
const keyController = require('../controllers/keyController');
const sessionController = require('../controllers/sessionController');

router.get('/', keyController.getKeys);
router.post('/', keyController.createKey);
router.delete('/:id', keyController.revokeKey);
router.patch('/:id/status', keyController.toggleKeyStatus);
router.patch('/:id/renew', keyController.renewKey);
router.patch('/sessions/:sessionId', sessionController.updateSessionLimits);


module.exports = router;

