require('dotenv').config();
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const { initWhatsAppSessions } = require('./services/whatsappManager');

// Modular Routes
const keyRoutes = require('./routes/keyRoutes');
const sessionRoutes = require('./routes/sessionRoutes');
const messageRoutes = require('./routes/messageRoutes');

const startQueueProcessor = require('./services/messageQueueProcessor');
const cron = require('node-cron');
const { stopAllClients } = require('./services/whatsappManager');


const app = express();

app.use(cors());
app.use(express.json());

// Admin Routes (for dashboard)
app.use('/admin/api/keys', keyRoutes);

// Public API Routes (v1)
app.use('/api/v1/sessions', sessionRoutes);
app.use('/api/v1/messages', messageRoutes);

const PORT = process.env.PORT || 5001;
const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/api-msg-sender';

mongoose.connect(MONGO_URI)
  .then(async () => {
    console.log('API Message Sender connected to MongoDB');
    // Start existing WhatsApp sessions if they were active
    await initWhatsAppSessions();
    // Start background queue processor
    startQueueProcessor();
    
    app.listen(PORT, () => {
      console.log(`API Backend running on port ${PORT}`);
    });
  })
  .catch(err => {
    console.error('Failed to connect to MongoDB', err);
    process.exit(1);
  });

// Scheduled Maintenance: Daily at 1:00 AM IST
cron.schedule('0 1 * * *', async () => {
  console.log('--- STARTING DAILY MAINTENANCE RESTART (1:00 AM IST) ---');
  try {
    await stopAllClients();
    console.log('All sessions closed. Restarting process...');
    
    // Small delay to ensure logs are written
    setTimeout(() => {
      process.exit(0); // This will cause PM2 or Nodemon to restart the server
    }, 5000);
  } catch (err) {
    console.error('Error during scheduled restart:', err);
  }
}, {
  scheduled: true,
  timezone: "Asia/Kolkata"
});

// Global Error Handlers to prevent process from crashing silently
process.on('unhandledRejection', (reason, promise) => {
    console.error('CRITICAL: Unhandled Rejection at:', promise, 'reason:', reason);
});

process.on('uncaughtException', (err, origin) => {
    console.error(`CRITICAL: Caught exception: ${err}\nException origin: ${origin}`);
});
