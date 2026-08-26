'use strict';

import { createHmac, timingSafeEqual } from 'node:crypto';
import { WebhookSignatureError } from '../errors/PaymentError.mjs';

export class StripeWebhookVerifier {
  constructor(options = {}) {
    this.secrets = normalizeSecrets(options.secrets || options.secret || []);
    this.toleranceSeconds = Number.isInteger(options.toleranceSeconds) ? Math.max(0, options.toleranceSeconds) : 300;
    this.clock = options.clock || Date;
  }

  verify(rawBody, headers = {}, options = {}) {
    const body = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(rawBody || '');
    const header = headerValue(headers, 'stripe-signature');
    if (!header) throw new WebhookSignatureError('Stripe-Signature header is required.');
    if (!this.secrets.length) throw new WebhookSignatureError('No Stripe webhook signing secret is configured.');

    const parsed = parseSignatureHeader(header);
    if (!parsed.timestamp || !parsed.v1.length) throw new WebhookSignatureError('Stripe signature header is malformed.');
    const tolerance = options.toleranceSeconds ?? this.toleranceSeconds;
    const age = Math.abs(Math.floor(this.clock.now() / 1_000) - parsed.timestamp);
    if (tolerance > 0 && age > tolerance) {
      throw new WebhookSignatureError('Stripe webhook timestamp is outside the allowed tolerance.', {
        details: { ageSeconds: age, toleranceSeconds: tolerance },
      });
    }

    const signedPayload = Buffer.concat([Buffer.from(String(parsed.timestamp)), Buffer.from('.'), body]);
    let matchedKeyId = null;
    for (const descriptor of this.secrets) {
      const expected = createHmac('sha256', descriptor.secret).update(signedPayload).digest('hex');
      if (parsed.v1.some((signature) => safeEqual(expected, signature))) {
        matchedKeyId = descriptor.id;
        break;
      }
    }
    if (!matchedKeyId) throw new WebhookSignatureError();

    let event;
    try { event = JSON.parse(body.toString('utf8')); }
    catch (cause) { throw new WebhookSignatureError('Stripe webhook body is not valid JSON.', { cause }); }
    if (!event?.id || !event?.type) throw new WebhookSignatureError('Stripe webhook event must include id and type.');

    return {
      provider: 'stripe',
      event,
      eventId: String(event.id),
      type: String(event.type),
      timestamp: parsed.timestamp,
      keyId: matchedKeyId,
      signatureVersion: 'v1',
      rawBody: body,
    };
  }
}

function normalizeSecrets(value) {
  const list = Array.isArray(value) ? value : [value];
  return list.filter(Boolean).map((item, index) => {
    if (typeof item === 'string' || Buffer.isBuffer(item)) return { id: `key-${index + 1}`, secret: item };
    return { id: item.id || `key-${index + 1}`, secret: item.secret || item.value };
  }).filter((item) => item.secret);
}

function parseSignatureHeader(header) {
  const result = { timestamp: null, v1: [] };
  for (const part of String(header).split(',')) {
    const [key, value] = part.trim().split('=', 2);
    if (key === 't') result.timestamp = Number(value);
    if (key === 'v1' && value) result.v1.push(value);
  }
  return result;
}

function headerValue(headers, name) {
  const normalized = name.toLowerCase();
  if (typeof headers?.get === 'function') return headers.get(name) || headers.get(normalized);
  return headers?.[normalized] || headers?.[name] || headers?.[name.toUpperCase()] || null;
}

function safeEqual(left, right) {
  const a = Buffer.from(String(left));
  const b = Buffer.from(String(right));
  return a.length === b.length && timingSafeEqual(a, b);
}

export default StripeWebhookVerifier;
