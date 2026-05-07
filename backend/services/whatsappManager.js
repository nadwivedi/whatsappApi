const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode');
const ApiKey = require('../models/ApiKey');
const Session = require('../models/Session');
const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

const clients = new Map(); // Keyed by sessionId
const qrCallbacks = new Map();
const pendingInitializations = new Map(); // Track ongoing initializations

const getSessionPath = (sessionId) => path.join(__dirname, '../.wwebjs_auth', `session-${sessionId}`);

const initializeClient = async (sessionId, onQrGenerated = null, failIfLoggedOut = false) => {
  // 1. If already active, return the existing client
  if (clients.has(sessionId)) {
    if (onQrGenerated) onQrGenerated(null); 
    return clients.get(sessionId);
  }

  // 2. If already starting up, wait for that process instead of starting a new one
  if (pendingInitializations.has(sessionId)) {
    console.log(`Waiting for ongoing initialization of session: ${sessionId}`);
    const result = await pendingInitializations.get(sessionId);
    if (onQrGenerated) onQrGenerated(null);
    return result;
  }

  let resolveInit, rejectInit;
  const initializationPromise = new Promise((resolve, reject) => {
    resolveInit = resolve;
    rejectInit = reject;
  });

  pendingInitializations.set(sessionId, initializationPromise);

  (async () => {
    let resolved = false;
    let client = null;

    try {
      client = new Client({
        authStrategy: new LocalAuth({ clientId: sessionId }),
        webVersionCache: {
          type: 'remote',
          remotePath: 'https://raw.githubusercontent.com/wppconnect-team/wa-version/main/html/2.2412.54.html',
        },
        puppeteer: {
          headless: true,
          args: [
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-dev-shm-usage',
            '--disable-accelerated-2d-canvas',
            '--no-first-run',
            '--no-zygote',
            '--disable-gpu'
          ]
        }
      });

      const timeout = setTimeout(async () => {
        if (!resolved) {
          resolved = true;
          pendingInitializations.delete(sessionId);
          console.error(`[WhatsApp] Initialization Timeout (3m) for session: ${sessionId}. Session may be stuck or internet slow.`);
          
          await Session.findOneAndUpdate(
            { sessionId },
            { whatsappConnected: false }
          );

          if (client) {
            try {
              console.log(`[WhatsApp] Force destroying stuck client for session: ${sessionId}`);
              await client.destroy();
            } catch (e) {}
          }
          resolveInit(null);
        }
      }, 180000); // 180s timeout

      client.on('loading_screen', (percent, message) => {
        console.log(`[WhatsApp] Session ${sessionId} LOADING: ${percent}% - ${message}`);
      });

      client.on('qr', (qr) => {
        console.log(`[WhatsApp] QR generated for session: ${sessionId}`);
        
        // If we got a QR, it means the browser launched successfully.
        if (!failIfLoggedOut) {
            clearTimeout(timeout);
        }

        if (onQrGenerated) {
          qrcode.toDataURL(qr, (err, url) => {
            onQrGenerated({ success: true, qr: url, sessionId });
          });
        }
        
        if (failIfLoggedOut && !resolved) {
          resolved = true;
          clearTimeout(timeout);
          pendingInitializations.delete(sessionId);
          client.destroy().catch(() => {});
          console.log(`[WhatsApp] Session ${sessionId} requires QR scan (Logged Out) but failIfLoggedOut is true. Skipping.`);
          resolveInit(null);
        }
      });

      client.on('authenticated', async () => {
        console.log(`[WhatsApp] Session ${sessionId} AUTHENTICATED. Waiting for READY...`);
        await Session.findOneAndUpdate(
          { sessionId },
          { whatsappConnected: true }
        );
      });

      client.on('ready', async () => {
        console.log(`[WhatsApp] Session ${sessionId} READY`);
        const number = client.info.wid.user;
        clients.set(sessionId, client);
        
        await Session.findOneAndUpdate(
          { sessionId },
          { 
            whatsappConnected: true, 
            whatsappNumber: number, 
            connectedAt: new Date() 
          }
        );

        if (!resolved) {
          resolved = true;
          clearTimeout(timeout);
          pendingInitializations.delete(sessionId);
          if (onQrGenerated) onQrGenerated({ success: true, sessionId });
          resolveInit(client);
        }
      });

      client.on('change_state', (state) => {
        console.log(`[WhatsApp] Session ${sessionId} STATE CHANGE: ${state}`);
        if (state === 'CONFLICT' || state === 'UNPAIRED' || state === 'UNLAUNCHED') {
            Session.findOneAndUpdate({ sessionId }, { whatsappConnected: false }).catch(() => {});
        }
      });

      client.on('disconnected', async (reason) => {
        console.log(`[WhatsApp] Session ${sessionId} DISCONNECTED:`, reason);
        clients.delete(sessionId);
        
        // Only mark as disconnected in DB if it's NOT an intentional destroy/navigation
        if (reason !== 'NAVIGATION') {
            await Session.findOneAndUpdate(
              { sessionId }, { whatsappConnected: false, whatsappNumber: null }
            );
        }
      });

      await client.initialize();

    } catch (err) {
      pendingInitializations.delete(sessionId);
      if (!resolved) {
        resolved = true;
        // Swallow common Puppeteer navigation errors during teardown or internet issues
        if (err.message.includes('Navigating frame was detached') || 
            err.message.includes('LifecycleWatcher terminated') ||
            err.message.includes('Target closed') ||
            err.message.includes('Session closed') ||
            err.message.includes('ERR_INTERNET_DISCONNECTED') ||
            err.message.includes('ERR_PROXY_CONNECTION_FAILED') ||
            err.message.includes('ERR_NAME_NOT_RESOLVED')) {
            console.log(`Initialization safely interrupted for session: ${sessionId} - Reason: ${err.message}`);
            resolveInit(null);
        } else {
            console.error(`CRITICAL Init Error for ${sessionId}:`, err);
            resolveInit(null); // Resolve to null instead of rejecting to avoid crashing callers
        }
      }
      if (client) client.destroy().catch(() => {});
    }
  })().catch(err => {
    console.error(`Unhandled error in initializeClient IIFE for ${sessionId}:`, err);
    if (!resolved) {
        resolved = true;
        resolveInit(null);
    }
  });

  return initializationPromise;
};


const getClientBySessionId = (sessionId) => {
  return clients.get(sessionId);
};

const requestQrForNewSession = async (apiDoc) => {
  // Generate a brand new independent session ID linked to this API Key
  const newSessionId = `sess_${uuidv4().split('-')[0]}`;
  
  // Create Session record in DB
  await Session.create({
    apiKey: apiDoc._id,
    sessionId: newSessionId,
    whatsappConnected: false
  });

  return new Promise((resolve) => {
    initializeClient(newSessionId, (response) => {
      resolve(response);
    }).catch(err => {
        console.error(`Error in requestQrForNewSession initializeClient:`, err);
        resolve({ success: false, error: err.message });
    });
  });
};

const initWhatsAppSessions = async () => {
  console.log("Lazy Session Loading Enabled: Browsers will start only when messages are pending.");
};

const logoutSession = async (sessionId) => {
  const client = clients.get(sessionId);
  if (client) {
    try {
      await client.logout();
    } catch (err) {
      console.error("Error during logout", err);
    }
    clients.delete(sessionId);
  }
  
  // Delete Session from DB
  await Session.findOneAndDelete({ sessionId });
  
  const sessionDir = getSessionPath(sessionId);
  if (fs.existsSync(sessionDir)) {
      fs.rmSync(sessionDir, { recursive: true, force: true });
  }
};

const logoutAllSessionsForKey = async (apiKeyId) => {
    const sessions = await Session.find({ apiKey: apiKeyId });
    for (const session of sessions) {
        await logoutSession(session.sessionId);
    }
};

const stopClient = async (sessionId) => {
    const client = clients.get(sessionId);
    if (client) {
        try {
            // Unregister listeners to prevent whatsappConnected from being set to false in DB
            client.removeAllListeners('disconnected');
            await client.destroy();
            console.log(`[RAM] Stopped idle browser for Session: ${sessionId}. Account remains 'Online' in DB.`);
        } catch (err) {
            console.error(`Error stopping client ${sessionId}`, err);
        }
        clients.delete(sessionId);
    }
};

const stopAllClients = async () => {
    console.log("Stopping all active sessions for maintenance...");
    const sessionIds = Array.from(clients.keys());
    for (const sessionId of sessionIds) {
        await stopClient(sessionId);
    }
};

const stopAllClientsForKey = async (apiKeyId) => {
    const sessions = await Session.find({ apiKey: apiKeyId });
    for (const s of sessions) {
        // Only stop if it's in the active clients map AND not currently in the middle of a QR init
        if (clients.has(s.sessionId) && !pendingInitializations.has(s.sessionId)) {
            await stopClient(s.sessionId);
        }
    }
};

module.exports = {
  initializeClient,
  getClientBySessionId,
  requestQrForNewSession,
  initWhatsAppSessions,
  logoutSession,
  logoutAllSessionsForKey,
  stopClient,
  stopAllClients,
  stopAllClientsForKey,
  pendingInitializations
};


