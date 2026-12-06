/**
 * Amanat (امانت) — Self-Hosted WhatsApp Gateway API ($0/message)
 *
 * Lightweight Node.js + Baileys Multi-Device REST API with built-in Anti-Ban Safety Shield:
 *  - Pure WebSocket engine (~90 MB RAM — runs on Google Cloud / Oracle Always-Free VM)
 *  - Auto-normalizes Pakistani phone numbers (0305-6299003 -> 923056299003@s.whatsapp.net)
 *  - Verifies recipient exists on WhatsApp (`onWhatsApp`) before sending
 *  - FIFO queue with human-like random spacing (2.5s - 4.5s) + brief typing presence
 *  - Configurable hourly safety cap (`MAX_PER_HOUR`, default 40)
 *  - Persistent `auth_info/` session so restarts keep your paired SIM connected
 *
 * Endpoints (all except /health require header `X-Amanat-WA-Key: <API_KEY>`):
 *  - GET  /health  -> public liveness probe
 *  - GET  /status  -> { connected, connecting, phone, pushName, qrDataUrl, queueLength, sentThisHour, maxPerHour }
 *  - POST /send    -> { phone?: string, phones?: string[], text: string }
 *  - POST /logout  -> unlinks SIM & generates fresh QR code
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import makeWASocket, {
  DisconnectReason,
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
} from '@whiskeysockets/baileys';
import QRCode from 'qrcode';
import pino from 'pino';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3100);
const API_KEY = (process.env.AMANAT_WA_API_KEY || 'amanat-wa-local-dev-key').trim();
const AUTH_DIR = path.resolve(process.env.AUTH_DIR || path.join(__dirname, 'auth_info'));
const MAX_PER_HOUR = Math.max(5, Number(process.env.MAX_PER_HOUR || 40));

const logger = pino({ level: process.env.LOG_LEVEL || 'warn' });

let sock = null;
let connectionState = {
  connected: false,
  connecting: true,
  phone: null,
  pushName: null,
  qrRaw: null,
  qrDataUrl: null,
  lastError: null,
  updatedAt: new Date().toISOString(),
};

// Anti-ban hourly rate tracker + FIFO queue + 5-min number lookup cache
const sentTimestamps = [];
const sendQueue = [];
let processingQueue = false;
const numberCheckCache = new Map(); // digits -> { exists: boolean, checkedAt: number }
const CHECK_CACHE_TTL_MS = 5 * 60 * 1000;

function pruneHourlyTracker() {
  const cutoff = Date.now() - 3600_000;
  while (sentTimestamps.length > 0 && sentTimestamps[0] < cutoff) {
    sentTimestamps.shift();
  }
}

/**
 * Normalize Pakistani / international phone numbers to digits-only format (e.g. 923056299003).
 */
function normalizeWhatsAppDigits(raw) {
  let digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return null;
  if (digits.startsWith('00')) digits = digits.slice(2);
  // Local Pakistani mobile format: 03XXXXXXXXX (11 digits) -> 923XXXXXXXXX
  if (digits.startsWith('03') && digits.length === 11) {
    digits = '92' + digits.slice(1);
  } else if (digits.startsWith('3') && digits.length === 10) {
    digits = '92' + digits;
  }
  if (digits.length < 10 || digits.length > 15) return null;
  return digits;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function processQueue() {
  if (processingQueue) return;
  processingQueue = true;
  try {
    while (sendQueue.length > 0) {
      const job = sendQueue.shift();
      if (!job) break;
      try {
        if (!sock || !connectionState.connected) {
          job.reject(new Error('WhatsApp Gateway is not connected. Please scan QR in Admin Board.'));
          continue;
        }
        pruneHourlyTracker();
        if (sentTimestamps.length >= MAX_PER_HOUR) {
          job.reject(
            new Error(`Anti-ban hourly safety cap reached (${MAX_PER_HOUR}/hr). Try again shortly.`)
          );
          continue;
        }

        const jid = `${job.digits}@s.whatsapp.net`;
        const [exists] = await sock.onWhatsApp(jid);
        if (!exists?.exists) {
          job.resolve({ phone: job.digits, delivered: false, reason: 'Number not registered on WhatsApp' });
          continue;
        }
        const targetJid = exists.jid || jid;

        // Brief human-like typing presence before sending
        try {
          await sock.sendPresenceUpdate('composing', targetJid);
          await sleep(650 + Math.floor(Math.random() * 550));
          await sock.sendPresenceUpdate('paused', targetJid);
        } catch {
          // Non-fatal
        }

        const sent = await sock.sendMessage(targetJid, { text: job.text });
        sentTimestamps.push(Date.now());
        job.resolve({
          phone: job.digits,
          delivered: true,
          messageId: sent?.key?.id || null,
        });

        // Human-like spacing between queued messages (2.5s - 4.5s)
        if (sendQueue.length > 0) {
          await sleep(2500 + Math.floor(Math.random() * 2000));
        }
      } catch (err) {
        job.reject(err);
      }
    }
  } finally {
    processingQueue = false;
  }
}

function enqueueMessage(digits, text) {
  return new Promise((resolve, reject) => {
    sendQueue.push({ digits, text, resolve, reject });
    void processQueue();
  });
}

async function startWhatsAppSocket() {
  connectionState.connecting = true;
  connectionState.lastError = null;
  connectionState.updatedAt = new Date().toISOString();

  if (!fs.existsSync(AUTH_DIR)) {
    fs.mkdirSync(AUTH_DIR, { recursive: true });
  }

  const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
  const { version } = await fetchLatestBaileysVersion();

  sock = makeWASocket({
    version,
    auth: state,
    logger,
    browser: ['Amanat Direct Welfare', 'Chrome', '1.0.0'],
    printQRInTerminal: false,
    syncFullHistory: false,
    markOnlineOnConnect: false,
  });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', async (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      connectionState.qrRaw = qr;
      try {
        connectionState.qrDataUrl = await QRCode.toDataURL(qr, {
          width: 300,
          margin: 2,
          color: { dark: '#064E3B', light: '#FFFFFF' },
        });
      } catch {
        connectionState.qrDataUrl = null;
      }
      connectionState.connected = false;
      connectionState.connecting = false;
      connectionState.updatedAt = new Date().toISOString();
      console.log('[Amanat WA] New QR code ready — open Admin Board -> Settings -> WhatsApp Gateway to scan!');
    }

    if (connection === 'open') {
      const meId = sock?.user?.id || '';
      const cleanPhone = meId.split(':')[0].split('@')[0] || null;
      connectionState = {
        connected: true,
        connecting: false,
        phone: cleanPhone ? `+${cleanPhone}` : null,
        pushName: sock?.user?.name || 'Amanat Escrow',
        qrRaw: null,
        qrDataUrl: null,
        lastError: null,
        updatedAt: new Date().toISOString(),
      };
      console.log(`[Amanat WA] Connected cleanly as ${connectionState.phone || 'linked device'}!`);
    }

    if (connection === 'close') {
      const statusCode = lastDisconnect?.error?.output?.statusCode;
      const loggedOut = statusCode === DisconnectReason.loggedOut;
      connectionState.connected = false;
      connectionState.connecting = !loggedOut;
      connectionState.lastError = loggedOut
        ? 'Logged out from phone. Please scan a new QR code.'
        : `Connection closed (code ${statusCode || 'unknown'}), reconnecting...`;
      connectionState.updatedAt = new Date().toISOString();
      console.warn('[Amanat WA]', connectionState.lastError);

      if (loggedOut) {
        try {
          fs.rmSync(AUTH_DIR, { recursive: true, force: true });
        } catch {
          // ignore
        }
        setTimeout(() => void startWhatsAppSocket(), 1500);
      } else {
        setTimeout(() => void startWhatsAppSocket(), 4000);
      }
    }
  });
}

function sendJson(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Amanat-WA-Key',
  });
  res.end(JSON.stringify(payload));
}

function isAuthorized(req) {
  const keyHeader = String(req.headers['x-amanat-wa-key'] || '').trim();
  const authHeader = String(req.headers['authorization'] || '').replace(/^Bearer\s+/i, '').trim();
  return keyHeader === API_KEY || authHeader === API_KEY;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 256_000) reject(new Error('Payload too large'));
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Amanat-WA-Key',
    });
    res.end();
    return;
  }

  const urlPath = (req.url || '/').split('?')[0];

  if (req.method === 'GET' && urlPath === '/health') {
    pruneHourlyTracker();
    sendJson(res, 200, {
      ok: true,
      service: 'amanat-whatsapp-gateway',
      connected: connectionState.connected,
      phone: connectionState.phone,
    });
    return;
  }

  if (!isAuthorized(req)) {
    sendJson(res, 401, { ok: false, error: 'Unauthorized: invalid X-Amanat-WA-Key' });
    return;
  }

  if (req.method === 'GET' && urlPath === '/status') {
    pruneHourlyTracker();
    sendJson(res, 200, {
      ok: true,
      ...connectionState,
      queueLength: sendQueue.length,
      sentThisHour: sentTimestamps.length,
      maxPerHour: MAX_PER_HOUR,
    });
    return;
  }

  if (req.method === 'POST' && urlPath === '/check-number') {
    try {
      const body = await readJsonBody(req);
      const digits = normalizeWhatsAppDigits(body.phone);
      if (!digits) {
        sendJson(res, 400, { ok: false, error: 'Invalid phone number format' });
        return;
      }
      if (!sock || !connectionState.connected) {
        sendJson(res, 200, { ok: true, available: null, reason: 'gateway_offline' });
        return;
      }
      const cached = numberCheckCache.get(digits);
      if (cached && Date.now() - cached.checkedAt < CHECK_CACHE_TTL_MS) {
        sendJson(res, 200, { ok: true, phone: `+${digits}`, available: cached.exists, cached: true });
        return;
      }
      const jid = `${digits}@s.whatsapp.net`;
      const [resCheck] = await sock.onWhatsApp(jid);
      const exists = Boolean(resCheck?.exists);
      numberCheckCache.set(digits, { exists, checkedAt: Date.now() });
      sendJson(res, 200, { ok: true, phone: `+${digits}`, available: exists, cached: false });
    } catch (err) {
      sendJson(res, 200, {
        ok: true,
        available: null,
        reason: err instanceof Error ? err.message : 'lookup_failed',
      });
    }
    return;
  }

  if (req.method === 'POST' && urlPath === '/send') {
    try {
      const body = await readJsonBody(req);
      const text = String(body.text || '').trim();
      const rawPhones = Array.isArray(body.phones)
        ? body.phones
        : body.phone
        ? [body.phone]
        : [];
      const normalized = Array.from(
        new Set(rawPhones.map(normalizeWhatsAppDigits).filter(Boolean))
      );

      if (!text) {
        sendJson(res, 400, { ok: false, error: 'Missing message text' });
        return;
      }
      if (normalized.length === 0) {
        sendJson(res, 400, { ok: false, error: 'No valid WhatsApp phone number provided' });
        return;
      }
      if (!connectionState.connected) {
        sendJson(res, 503, {
          ok: false,
          error: 'WhatsApp Gateway is not paired yet. Scan QR code in Admin Board -> Settings.',
        });
        return;
      }

      const results = [];
      for (const digits of normalized) {
        try {
          const r = await enqueueMessage(digits, text);
          results.push(r);
        } catch (err) {
          results.push({
            phone: digits,
            delivered: false,
            reason: err instanceof Error ? err.message : 'Send failed',
          });
        }
      }

      const deliveredCount = results.filter((r) => r.delivered).length;
      sendJson(res, 200, {
        ok: deliveredCount > 0,
        deliveredCount,
        results,
      });
    } catch (err) {
      sendJson(res, 400, {
        ok: false,
        error: err instanceof Error ? err.message : 'Invalid request',
      });
    }
    return;
  }

  if (req.method === 'POST' && urlPath === '/logout') {
    try {
      if (sock) {
        await sock.logout().catch(() => {});
      }
      fs.rmSync(AUTH_DIR, { recursive: true, force: true });
      connectionState = {
        connected: false,
        connecting: true,
        phone: null,
        pushName: null,
        qrRaw: null,
        qrDataUrl: null,
        lastError: null,
        updatedAt: new Date().toISOString(),
      };
      setTimeout(() => void startWhatsAppSocket(), 800);
      sendJson(res, 200, { ok: true, message: 'Logged out. Generating new QR code...' });
    } catch (err) {
      sendJson(res, 500, {
        ok: false,
        error: err instanceof Error ? err.message : 'Logout failed',
      });
    }
    return;
  }

  sendJson(res, 404, { ok: false, error: 'Not found' });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[Amanat WA] Gateway API listening on http://localhost:${PORT}`);
  console.log(`[Amanat WA] Anti-Ban Cap: ${MAX_PER_HOUR} msgs/hr | Auth Dir: ${AUTH_DIR}`);
  void startWhatsAppSocket();
});
