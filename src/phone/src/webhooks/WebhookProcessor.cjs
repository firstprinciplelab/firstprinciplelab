"use strict";

const { SignatureVerifier } = require('./SignatureVerifier.cjs');
const { ReplayGuard } = require('./ReplayGuard.cjs');
const { WebhookVerificationError } = require('../errors/index.cjs');

class WebhookProcessor {
  constructor(options = {}, dependencies = {}) {
    this.options = { requireSignature: false, maxBodyBytes: 1024 * 1024, replayWindowMs: 5 * 60 * 1000, ...options };
    this.providers = dependencies.providers || new Map();
    this.receipts = dependencies.receipts;
    this.verifier = dependencies.verifier || new SignatureVerifier();
    this.replay = dependencies.replay || new ReplayGuard({ windowMs: this.options.replayWindowMs });
    this.metrics = dependencies.metrics || null;
  }

  async process(providerName, request = {}, providerConfig = {}) {
    try {
      const raw = bodyBuffer(request);
      if (raw.length > this.options.maxBodyBytes) throw new WebhookVerificationError('Webhook payload is too large.', { code: 'PHONE_WEBHOOK_TOO_LARGE', status: 413 });
      const provider = this.providers.get(String(providerName).toLowerCase());
      const config = { requireSignature: this.options.requireSignature, ...providerConfig };
      if (this.options.requireSignature || config.secret || config.authToken) await this.verifier.verify(String(providerName).toLowerCase(), { ...request, rawBody: raw }, config, provider);
      const eventId = request.eventId || request.headers?.['x-event-id'] || request.headers?.['webhook-id'] || null;
      const timestamp = request.timestamp || request.headers?.['x-timestamp'] || request.headers?.['webhook-timestamp'] || Date.now();
      this.replay.assert(eventId, normalizeTimestamp(timestamp));
      const payload = parsePayload(request, raw);
      return await this.receipts.process(providerName, payload, { verified: true });
    } catch (error) {
      this.metrics?.recordWebhookFailure?.({ provider: providerName, code: error.code });
      throw error;
    }
  }
}

function bodyBuffer(request) {
  if (Buffer.isBuffer(request.rawBody)) return request.rawBody;
  if (request.rawBody instanceof Uint8Array) return Buffer.from(request.rawBody);
  if (typeof request.rawBody === 'string') return Buffer.from(request.rawBody);
  if (typeof request.body === 'string') return Buffer.from(request.body);
  return Buffer.from(JSON.stringify(request.body || {}));
}
function parsePayload(request, raw) {
  if (request.body && typeof request.body === 'object' && !Buffer.isBuffer(request.body)) return request.body;
  const text = raw.toString('utf8');
  const contentType = String(request.headers?.['content-type'] || '');
  if (contentType.includes('application/x-www-form-urlencoded')) return Object.fromEntries(new URLSearchParams(text));
  try { return JSON.parse(text || '{}'); } catch { return { raw: text }; }
}
function normalizeTimestamp(value) { const number = Number(value); if (!Number.isFinite(number)) return Date.parse(String(value)); return number < 10_000_000_000 ? number * 1000 : number; }
module.exports = { WebhookProcessor };
