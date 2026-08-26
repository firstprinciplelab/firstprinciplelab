"use strict";

const { createHmac, timingSafeEqual } = require('node:crypto');
const { WebhookVerificationError } = require('../errors/index.cjs');

class SignatureVerifier {
  verify(provider, request, config = {}, providerInstance = null) {
    if (typeof providerInstance?.verifyWebhook === 'function') return providerInstance.verifyWebhook(request, config);
    if (provider === 'twilio' && config.authToken) return this.verifyTwilio(request, config.authToken);
    if (config.secret) return this.verifyHmac(request, config);
    if (config.requireSignature === true) throw new WebhookVerificationError(`No signature verifier is configured for provider ${provider}.`);
    return true;
  }

  verifyHmac(request, config = {}) {
    const signature = header(request.headers, config.header || 'x-signature');
    if (!signature) throw new WebhookVerificationError('Webhook signature header is missing.');
    const body = rawBody(request);
    const algorithm = config.algorithm || 'sha256';
    const expected = createHmac(algorithm, config.secret).update(body).digest(config.encoding || 'hex');
    if (!safeEqual(stripPrefix(signature, config.prefix), expected)) throw new WebhookVerificationError();
    return true;
  }

  verifyTwilio(request, authToken) {
    const signature = header(request.headers, 'x-twilio-signature');
    if (!signature) throw new WebhookVerificationError('Twilio signature header is missing.');
    let payload = String(request.url || request.absoluteUrl || '');
    const params = request.params || request.body || {};
    if (params && typeof params === 'object' && !Buffer.isBuffer(params)) {
      for (const key of Object.keys(params).sort()) payload += key + String(params[key]);
    }
    const expected = createHmac('sha1', authToken).update(payload).digest('base64');
    if (!safeEqual(signature, expected)) throw new WebhookVerificationError('Twilio webhook signature verification failed.');
    return true;
  }
}

function rawBody(request) {
  if (Buffer.isBuffer(request.rawBody)) return request.rawBody;
  if (request.rawBody instanceof Uint8Array) return Buffer.from(request.rawBody);
  if (typeof request.rawBody === 'string') return Buffer.from(request.rawBody);
  if (typeof request.body === 'string') return Buffer.from(request.body);
  return Buffer.from(JSON.stringify(request.body || {}));
}
function header(headers = {}, name) { return headers[name] || headers[name.toLowerCase()] || headers[name.toUpperCase()] || null; }
function stripPrefix(value, prefix) { const text = String(value); return prefix && text.startsWith(prefix) ? text.slice(prefix.length) : text; }
function safeEqual(a, b) { const left = Buffer.from(String(a)); const right = Buffer.from(String(b)); return left.length === right.length && timingSafeEqual(left, right); }
module.exports = { SignatureVerifier };
