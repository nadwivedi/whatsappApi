const MessageQueue = require('../models/MessageQueue');
const ApiKey = require('../models/ApiKey');
const Session = require('../models/Session');
const { getClientBySessionId, initializeClient } = require('./whatsappManager');

// Keep track of the last used session index for each API Key to ensure Round-Robin
const roundRobinState = new Map(); // apiKeyId -> index

const processQueue = async () => {
  try {
    // Find all pending jobs
    const pendingJobs = await MessageQueue.find({ status: 'pending' }).sort({ createdAt: 1 });

    if (pendingJobs.length === 0) {
      // RAM Optimization: If no pending jobs at all, ensure all clients are stopped
      const { clients, stopClient } = require('./whatsappManager');
      if (clients && clients.size > 0) {
        const sessionIds = Array.from(clients.keys());
        for (const sid of sessionIds) {
          // Only stop if NOT in the middle of initialization
          const { pendingInitializations } = require('./whatsappManager');
          if (!pendingInitializations.has(sid)) {
            await stopClient(sid);
          }
        }
      }
      setTimeout(processQueue, 5000);
      return;
    }

    // Group jobs by API Key
    const jobsByKey = {};
    for (const job of pendingJobs) {
      const keyId = job.apiKeyId.toString();
      if (!jobsByKey[keyId]) jobsByKey[keyId] = [];
      jobsByKey[keyId].push(job);
    }

    for (const apiKeyId in jobsByKey) {
      const apiDoc = await ApiKey.findById(apiKeyId);
      if (!apiDoc || !apiDoc.isActive) {
        for (const job of jobsByKey[apiKeyId]) {
          job.status = 'failed';
          job.error = 'API Key not found or inactive';
          await job.save();
        }
        continue;
      }

      const { pendingInitializations, stopClient } = require('./whatsappManager');
      const allSessions = await Session.find({ apiKey: apiDoc._id });

      // Filter sessions that are marked as 'whatsappConnected' in DB
      // and NOT currently being initialized
      const connectedSessions = allSessions.filter(s => s.whatsappConnected && !pendingInitializations.has(s.sessionId));

      if (connectedSessions.length === 0) {
        console.log(`Key ${apiDoc.organizationName} has NO connected/authenticated sessions. Please scan QR.`);
        continue;
      }

      // Filter by limits
      const availableSessions = connectedSessions.filter(session =>
        session.sentThisHour < session.hourlyLimit && session.sentToday < session.dailyLimit
      );

      if (availableSessions.length === 0) {
        console.log(`All connected sessions for ${apiDoc.organizationName} hit their limits. Browser closed until reset.`);
        // Ensure browsers are closed if limits reached
        for (const s of connectedSessions) {
          await stopClient(s.sessionId);
        }
        continue;
      }

      // Pick the next available session (Round Robin)
      const keyIdStr = apiDoc._id.toString();
      let currentIndex = roundRobinState.get(keyIdStr) || 0;
      if (currentIndex >= availableSessions.length) currentIndex = 0;
      const targetSession = availableSessions[currentIndex];
      roundRobinState.set(keyIdStr, currentIndex + 1);

      // Process a batch of jobs for this session
      const batch = jobsByKey[apiKeyId].slice(0, 5); // Process up to 5 at a time for this session

      let client = getClientBySessionId(targetSession.sessionId);
      if (!client) {
        console.log(`[Queue] On-demand starting browser for ${targetSession.sessionId} to send ${batch.length} messages...`);
        try {
          client = await initializeClient(targetSession.sessionId, null, true);
        } catch (err) {
          console.error(`[Queue] Failed to start browser for ${targetSession.sessionId}: ${err.message}`);
          continue;
        }
      }

      if (!client) {
        console.error(`[Queue] Could not get client for session ${targetSession.sessionId}. Skipping batch.`);
        continue;
      }

      for (const job of batch) {
        // Double check limits inside the job loop
        const sessionInLoop = await Session.findById(targetSession._id);
        if (sessionInLoop.sentThisHour >= sessionInLoop.hourlyLimit || sessionInLoop.sentToday >= sessionInLoop.dailyLimit) {
          console.log(`[Queue] Session ${targetSession.sessionId} hit limits during batch. Stopping.`);
          await stopClient(targetSession.sessionId);
          break;
        }

        job.status = 'processing';
        await job.save();

        let formattedNumber = job.toNumber.replace(/\D/g, '');
        if (formattedNumber.length === 10) formattedNumber = `91${formattedNumber}`;
        if (!formattedNumber.endsWith('@c.us')) formattedNumber = `${formattedNumber}@c.us`;

        try {
          // Send message
          if (job.mediaUrl) {
            const { MessageMedia } = require('whatsapp-web.js');
            const media = await MessageMedia.fromUrl(job.mediaUrl, { filename: job.mediaFilename });
            await client.sendMessage(formattedNumber, media, { caption: job.messageBody });
          } else {
            await client.sendMessage(formattedNumber, job.messageBody);
          }

          job.status = 'sent';
          job.sentAt = new Date();
          await job.save();

          // Update counters
          const sessionUpdate = { $set: { lastSentAt: new Date() } };
          const nowTime = new Date().getTime();

          if (!sessionInLoop.hourlyResetAt || nowTime >= new Date(sessionInLoop.hourlyResetAt).getTime()) {
            sessionUpdate.$set.sentThisHour = 1;
            sessionUpdate.$set.hourlyResetAt = new Date(nowTime + 60 * 60 * 1000);
          } else {
            sessionUpdate.$inc = { sentThisHour: 1 };
          }

          if (!sessionInLoop.dailyResetAt || nowTime >= new Date(sessionInLoop.dailyResetAt).getTime()) {
            sessionUpdate.$set.sentToday = 1;
            sessionUpdate.$set.dailyResetAt = new Date(nowTime + 24 * 60 * 60 * 1000);
          } else {
            sessionUpdate.$inc = { ...sessionUpdate.$inc, sentToday: 1 };
          }

          await Session.findByIdAndUpdate(targetSession._id, sessionUpdate);

        } catch (err) {
          console.error(`[Queue] Failed to send to ${job.toNumber}:`, err.message);

          job.retryCount = (job.retryCount || 0) + 1;
          job.error = err.message;

          if (job.retryCount <= 1) {
            console.log(`[Queue] Retrying job ${job._id} (Attempt ${job.retryCount + 1})...`);
            job.status = 'pending';
          } else {
            console.log(`[Queue] Job ${job._id} failed after ${job.retryCount} retries.`);
            job.status = 'failed';
          }
          await job.save();
        }

        // Delay between messages
        const delay = Math.floor(Math.random() * 3000) + 2000;
        await new Promise(r => setTimeout(r, delay));
      }

      // After batch, check if more messages exist for THIS API KEY
      const remainingJobs = await MessageQueue.countDocuments({ apiKeyId: apiDoc._id, status: 'pending' });
      if (remainingJobs === 0) {
        console.log(`[Queue] No more messages for ${apiDoc.organizationName}. Closing browser.`);
        await stopClient(targetSession.sessionId);
      }
    }

    setTimeout(processQueue, 3000);

  } catch (err) {
    console.error("Queue Processor Error", err);
    setTimeout(processQueue, 5000);
  }
};


const startQueueProcessor = async () => {
  console.log("Started Multi-Session Queue Processor...");
  try {
    // Recovery: Reset stuck 'processing' jobs back to 'pending' on startup
    const result = await MessageQueue.updateMany({ status: 'processing' }, { status: 'pending' });
    if (result.modifiedCount > 0) {
      console.log(`[Queue] Recovered ${result.modifiedCount} stuck processing jobs.`);
    }
  } catch (err) {
    console.error("Failed to recover stuck jobs on startup", err);
  }
  processQueue();
};

module.exports = startQueueProcessor;

