'use strict';

import { createServiceEnvelope } from '../envelope/ServiceEnvelope.js';
import { errorRecord } from '../support/safe.js';
import { DeliveryState } from '../delivery/DeliveryState.js';

/** Attach the canonical service-envelope boundary to RawNode HTTP routing. */
export class HttpServiceBridge {
  constructor(options = {}) {
    this.dispatcher = options.dispatcher;
    this.contracts = options.contracts;
    this.manager = options.manager || null;
    this.path = options.path || '/_rawnode/microservice/:service/:operation';
    this.healthPath = options.healthPath || '/_rawnode/microservice/health';
    this.manifestPath = options.manifestPath || '/_rawnode/microservice/manifest';
    this.maxPayloadBytes = Number(options.maxPayloadBytes) || 8 * 1024 * 1024;
    this.exposeInternalRoutes = options.exposeInternalRoutes === true;
    this.attached = false;
    this.routes = [];
  }

  attach(router) {
    if (this.attached || !router) return this;
    if (typeof router.post !== 'function') {
      throw new TypeError('HttpServiceBridge requires a router with post().');
    }

    this.routes.push(router.post(this.path, async (req, res) => {
      let envelope = null;
      try {
        const body = await readJson(req, this.maxPayloadBytes);
        const serviceName = req.params?.service || body?.service;
        const operationName = req.params?.operation || body?.operation;
        envelope = body?.schema
          ? body
          : this.createEnvelope(serviceName, operationName, body, req);
        const value = await this.dispatcher.dispatch(envelope, {
          transport: 'http',
          request: req,
          response: res,
          signal: req.signal,
        });
        return sendJson(res, 200, {
          ok: true,
          delivery: DeliveryState.ACKNOWLEDGED,
          value,
          messageId: envelope.id,
          attemptId: envelope.attemptId,
          requestId: envelope.requestId,
          correlationId: envelope.correlationId,
        });
      } catch (error) {
        return sendJson(res, Number(error?.status) || 500, {
          ok: false,
          delivery: error?.delivery || DeliveryState.SERVER_REJECTED,
          messageId: envelope?.id || null,
          attemptId: envelope?.attemptId || null,
          error: errorRecord(error, {
            includeDetails: process.env.NODE_ENV !== 'production',
          }),
        });
      }
    }));

    if (this.exposeInternalRoutes) {
      this.routes.push(router.get(
        this.healthPath,
        (_req, res) => sendJson(res, 200, this.manager?.health?.() || this.dispatcher.health()),
      ));
      this.routes.push(router.get(
        this.manifestPath,
        (_req, res) => sendJson(res, 200, this.contracts.manifest()),
      ));
    }

    this.attached = true;
    return this;
  }

  createEnvelope(serviceName, operationName, body, req) {
    const service = this.contracts.service(serviceName);
    const operation = service.operation(operationName);
    const headers = req.headers || {};
    return createServiceEnvelope({
      ...body,
      service: service.name,
      serviceVersion: service.version,
      operation: operation.name,
      operationVersion: operation.version,
      kind: operation.kind,
      contractHash: service.contractHash,
      payload: body?.payload ?? body,
      requestId: req.id || req.requestId || headers['x-request-id'],
      correlationId: headers['x-rawnode-correlation-id'],
      causationId: headers['x-rawnode-causation-id'],
      traceparent: headers.traceparent,
      tracestate: headers.tracestate,
      tenantId: req.tenant?.id || req.tenantId,
      principal: req.user || req.auth?.user || null,
      idempotencyKey: headers['idempotency-key'] || body?.idempotencyKey,
      deadlineAt: numericHeader(headers['x-rawnode-deadline-at']) || body?.deadlineAt,
      attemptId: headers['x-rawnode-attempt-id'] || body?.attemptId,
    });
  }

  detach() {
    this.attached = false;
    this.routes = [];
    return this;
  }

  health() {
    return {
      ok: this.attached,
      ready: this.attached,
      protocol: 'http',
      path: this.path,
      routes: this.routes.length,
    };
  }

  async close() { this.detach(); }
}

async function readJson(req, maxBytes) {
  if (req.body !== undefined) return req.body;
  if (typeof req.json === 'function') return await req.json();
  if (!req || typeof req.on !== 'function') return {};
  return await new Promise((resolve, reject) => {
    const chunks = [];
    let bytes = 0;
    let settled = false;
    const fail = (error) => {
      if (settled) return;
      settled = true;
      reject(error);
    };
    req.on('data', (chunk) => {
      if (settled) return;
      bytes += chunk.length;
      if (bytes > maxBytes) {
        const error = Object.assign(
          new Error('Microservice request body is too large.'),
          { code: 'MICROSERVICE_PAYLOAD_TOO_LARGE', status: 413 },
        );
        req.destroy?.(error);
        fail(error);
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {});
      } catch (cause) {
        reject(Object.assign(
          new Error('Microservice request body is invalid JSON.'),
          { code: 'MICROSERVICE_JSON_INVALID', status: 400, cause },
        ));
      }
    });
    req.on('error', fail);
  });
}

function numericHeader(value) {
  const number = Number(Array.isArray(value) ? value[0] : value);
  return Number.isFinite(number) && number > 0 ? number : null;
}

function sendJson(res, status, payload) {
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    return res.status(status).json(payload);
  }
  if (typeof res.json === 'function') {
    res.statusCode = status;
    return res.json(payload);
  }
  const body = Buffer.from(JSON.stringify(payload));
  res.statusCode = status;
  res.setHeader?.('content-type', 'application/json; charset=utf-8');
  res.setHeader?.('content-length', String(body.length));
  res.end?.(body);
  return payload;
}

export default HttpServiceBridge;
