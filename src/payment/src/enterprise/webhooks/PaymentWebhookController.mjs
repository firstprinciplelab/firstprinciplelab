'use strict';

import { PaymentValidationError } from '../errors/PaymentError.mjs';

export async function readRawBody(req, maxBytes = 2 * 1024 * 1024) {
  if (Buffer.isBuffer(req?.rawBody)) return req.rawBody;
  if (typeof req?.rawBody === 'string') return Buffer.from(req.rawBody);
  if (Buffer.isBuffer(req?.body)) return req.body;
  if (typeof req?.body === 'string') return Buffer.from(req.body);
  if (!req?.[Symbol.asyncIterator]) throw new PaymentValidationError('Raw webhook body is unavailable. Register the webhook route before JSON body parsing.');
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    bytes += buffer.length;
    if (bytes > maxBytes) throw new PaymentValidationError('Payment webhook body exceeds the configured size limit.', { code: 'PAYMENT_WEBHOOK_TOO_LARGE', status: 413 });
    chunks.push(buffer);
  }
  return Buffer.concat(chunks, bytes);
}

export class PaymentWebhookController {
  constructor(processor, options = {}) {
    this.processor = processor;
    this.maxBodyBytes = Math.max(1, Number(options.maxBodyBytes ?? 2 * 1024 * 1024));
    this.resolveTenant = options.resolveTenant || null;
  }
  async handle(req, res) {
    try {
      const provider = req?.params?.provider || req?.param?.('provider') || req?.provider || 'stripe';
      const rawBody = await readRawBody(req, this.maxBodyBytes);
      const tenantId = this.resolveTenant ? await this.resolveTenant(req) : req?.tenant?.id || req?.tenantId || null;
      const result = await this.processor.ingest(provider, rawBody, req?.headers || {}, { tenantId, context: { tenantId, traceId: req?.traceId || req?.id || null, requestId: req?.id || null } });
      return send(res, 200, { received: true, ...result });
    } catch (error) {
      return send(res, Number(error?.status || 400), { received: false, error: { code: error?.code || 'PAYMENT_WEBHOOK_ERROR', message: error?.message || 'Webhook rejected.' } });
    }
  }
  register(router, path = '/webhooks/payment/:provider') {
    if (!router || typeof router.post !== 'function') throw new TypeError('Payment webhook router must expose post(path, handler).');
    router.post(path, (req, res) => this.handle(req, res));
    return this;
  }
}

function send(res, status, body) {
  if (typeof res?.status === 'function') {
    const target = res.status(status);
    if (typeof target?.json === 'function') return target.json(body);
    if (typeof target?.send === 'function') return target.send(body);
  }
  const raw = res?.raw || res;
  if (raw) {
    raw.statusCode = status;
    raw.setHeader?.('Content-Type', 'application/json; charset=utf-8');
    raw.end?.(JSON.stringify(body));
  }
  return body;
}

export default PaymentWebhookController;
