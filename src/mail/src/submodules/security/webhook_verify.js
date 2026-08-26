'use strict';

const crypto = require('crypto');

// ----- helpers -----
function toBufferUtf8(s) { return Buffer.from(String(s == null ? '' : s), 'utf8'); }

function safeEqualHex(aHex, bHex) {
  const a = Buffer.from(String(aHex || ''), 'hex');
  const b = Buffer.from(String(bHex || ''), 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function parseEd25519PublicKey(input) {
  if (!input || String(input).trim().length === 0) throw new Error('sendgrid public key is empty');
  const s = String(input).trim();
  if (s.includes('BEGIN PUBLIC KEY')) {
    return crypto.createPublicKey(s);
  }
  // assume base64 SPKI
  const der = Buffer.from(s, 'base64');
  return crypto.createPublicKey({ key: der, format: 'der', type: 'spki' });
}

// ----- Mailgun: HMAC-SHA256 over timestamp + token, secret = signingKey -----
function verifyMailgunSignature(sig, signingKey, opts = {}) {
  if (!sig || !signingKey) return { ok: false, reason: 'missing_signature_or_key' };
  const timestamp = String(sig.timestamp || '');
  const token = String(sig.token || '');
  const signature = String(sig.signature || sig.signatureHex || '');

  // replay protection
  const toleranceSec = Number.isFinite(+opts.toleranceSec) ? +opts.toleranceSec : 300;
  const now = Math.floor(Date.now() / 1000);
  const tsNum = parseInt(timestamp, 10);
  if (!Number.isFinite(tsNum)) return { ok: false, reason: 'invalid_timestamp' };
  if (Math.abs(now - tsNum) > toleranceSec) return { ok: false, reason: 'timestamp_out_of_tolerance' };

  const mac = crypto.createHmac('sha256', signingKey).update(timestamp + token, 'utf8').digest('hex');
  const ok = safeEqualHex(mac, signature);
  return ok ? { ok: true } : { ok: false, reason: 'bad_signature' };
}

// ----- SendGrid: Ed25519 over (timestamp + nonce + body) with public key -----
function verifySendGridSignature(rawBody, headers, publicKey, opts = {}) {
  try {
    const h = {};
    for (const k of Object.keys(headers || {})) h[k.toLowerCase()] = headers[k];

    const sigB64 = h['x-twilio-email-event-webhook-signature'];
    const ts = h['x-twilio-email-event-webhook-timestamp'];
    const nonce = h['x-twilio-email-event-webhook-nonce'] || '';

    if (!sigB64 || !ts) return { ok: false, reason: 'missing_headers' };

    // replay protection
    const toleranceSec = Number.isFinite(+opts.toleranceSec) ? +opts.toleranceSec : 300;
    const now = Math.floor(Date.now() / 1000);
    const tsNum = parseInt(String(ts), 10);
    if (!Number.isFinite(tsNum)) return { ok: false, reason: 'invalid_timestamp' };
    if (Math.abs(now - tsNum) > toleranceSec) return { ok: false, reason: 'timestamp_out_of_tolerance' };

    const key = parseEd25519PublicKey(publicKey);
    const data = toBufferUtf8(String(ts) + String(nonce) + String(rawBody || ''));
    const sig = Buffer.from(String(sigB64), 'base64');

    // Ed25519 uses algorithm=null
    const ok = crypto.verify(null, data, key, sig);
    return ok ? { ok: true } : { ok: false, reason: 'bad_signature' };
  } catch (e) {
    return { ok: false, reason: 'exception:' + e.message };
  }
}

module.exports = {
  verifyMailgunSignature,
  verifySendGridSignature,
};


