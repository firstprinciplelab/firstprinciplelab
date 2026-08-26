'use strict';

const crypto = require('node:crypto');
const { verifyMailgunSignature, verifySendGridSignature } = require('../security/webhook_verify');
const { normalizeMailgun, normalizeSendGrid } = require('../security/webhook_normalize');

function safeJson(raw) {
  if (raw == null || raw === '') return {};
  if (Buffer.isBuffer(raw)) raw = raw.toString('utf8');
  if (typeof raw === 'object') return raw;
  try { return JSON.parse(String(raw)); } catch { return null; }
}

function bodyHash(raw) {
  return crypto.createHash('sha256').update(Buffer.isBuffer(raw) ? raw : Buffer.from(String(raw || ''), 'utf8')).digest('hex');
}

class MemoryReplayStore {
  constructor({ ttlMs = 10 * 60 * 1000, max = 10000 } = {}) {
    this.ttlMs = ttlMs;
    this.max = max;
    this.map = new Map();
  }

  async seen(key) {
    this._prune();
    return this.map.has(String(key));
  }

  async mark(key) {
    this._prune();
    this.map.set(String(key), Date.now() + this.ttlMs);
    if (this.map.size > this.max) {
      const first = this.map.keys().next().value;
      if (first) this.map.delete(first);
    }
  }

  _prune() {
    const now = Date.now();
    for (const [k, exp] of this.map) if (exp <= now) this.map.delete(k);
  }
}

class WebhookPipeline {
  constructor(options = {}) {
    this.config = options.config || {};
    this.eventLog = options.eventLog || null;
    this.suppression = options.suppression || null;
    this.status = options.status || null;
    this.events = options.events || null;
    this.logger = options.logger || console;
    this.replay = options.replay || new MemoryReplayStore(options.replayOptions || {});
    this.verify = options.verify !== false;
  }

  async handle(provider, { rawBody, headers = {}, parsedBody = undefined, remote = '' } = {}) {
    const name = String(provider || '').toLowerCase();
    const body = parsedBody === undefined ? safeJson(rawBody) : parsedBody;
    if (!body) return { ok: false, status: 400, reason: 'invalid_json' };

    const replayKey = this._replayKey(name, rawBody, headers, body);
    if (await this.replay.seen(replayKey)) {
      return { ok: true, status: 202, duplicate: true, events: [] };
    }

    const verified = this.verify ? this._verify(name, rawBody, headers, body) : { ok: true };
    if (!verified.ok) {
      await this._persist({ provider: name, type: 'webhook_rejected', reason: verified.reason, remote, hash: bodyHash(rawBody || JSON.stringify(body)) });
      return { ok: false, status: 401, reason: verified.reason || 'bad_signature' };
    }

    const normalized = this._normalize(name, body);
    await this.replay.mark(replayKey);

    for (const event of normalized) {
      await this._persist({ ...event, remote, verified: true });
      await this.status?.recordWebhookEvent?.(event);
      await this.suppression?.ingestWebhookEvent?.(event, { remote });
      await this.events?.dispatch?.(`mail:webhook:${event.type}`, event);
      await this.events?.dispatch?.('mail:webhook', event);
    }

    return { ok: true, status: 202, events: normalized };
  }

  _verify(provider, rawBody, headers, body) {
    const cfg = this.config[provider] || {};
    if (provider === 'mailgun') {
      const sig = body && (body.signature || body.Signature || body);
      return verifyMailgunSignature(sig, cfg.signingKey || process.env.MAILGUN_SIGNING_KEY || '', cfg);
    }
    if (provider === 'sendgrid') {
      return verifySendGridSignature(rawBody, headers, cfg.publicKey || process.env.SENDGRID_WEBHOOK_PUBLIC_KEY || '', cfg);
    }
    if (cfg.secret) return { ok: true, warning: 'custom_provider_no_builtin_verifier' };
    return { ok: true, warning: 'verification_skipped_for_provider' };
  }

  _normalize(provider, body) {
    if (provider === 'mailgun') return normalizeMailgun(body);
    if (provider === 'sendgrid') return normalizeSendGrid(body);
    return Array.isArray(body) ? body : [body].filter(Boolean);
  }

  _replayKey(provider, rawBody, headers, body) {
    const h = Object.create(null);
    for (const k of Object.keys(headers || {})) h[k.toLowerCase()] = headers[k];
    const providerId = provider === 'mailgun'
      ? `${body?.signature?.timestamp || ''}:${body?.signature?.token || ''}:${body?.signature?.signature || ''}`
      : provider === 'sendgrid'
        ? `${h['x-twilio-email-event-webhook-timestamp'] || ''}:${h['x-twilio-email-event-webhook-nonce'] || ''}:${h['x-twilio-email-event-webhook-signature'] || ''}`
        : '';
    return provider + ':' + (providerId || bodyHash(rawBody || JSON.stringify(body)));
  }

  async _persist(event) {
    if (!this.eventLog) return;
    if (typeof this.eventLog.append === 'function') return this.eventLog.append(event);
    if (typeof this.eventLog.write === 'function') return this.eventLog.write(event);
  }
}

module.exports = {
  MemoryReplayStore,
  WebhookPipeline,
};
