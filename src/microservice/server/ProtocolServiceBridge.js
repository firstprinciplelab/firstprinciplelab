'use strict';

import { createServiceEnvelope } from '../envelope/ServiceEnvelope.js';
import { errorRecord } from '../support/safe.js';

/** Attach service contracts to RawNode TCP, WebSocket, and UDP routers. */
export class ProtocolServiceBridge {
  constructor(options = {}) {
    this.dispatcher = options.dispatcher;
    this.contracts = options.contracts;
    this.attached = new Map();
  }

  attachTcp(router) {
    if (!router?.rpc) return false;
    for (const service of this.contracts.list()) {
      for (const operation of service.operations.values()) {
        if (!operation.transports.includes('tcp')) continue;
        const path = `/microservice/${service.name}/${operation.name}`;
        router.rpc('POST', path, async (request, response, context) => {
          try {
            const payload = request?.body ?? request?.payload ?? request;
            const envelope = this.envelope(service, operation, payload, request);
            const value = await this.dispatcher.dispatch(envelope, {
              transport: 'tcp', request, response, context, signal: request?.signal,
            });
            return respond(response, success(envelope, value));
          } catch (error) {
            return respond(response, failure(error));
          }
        }).name?.(`microservice.tcp.${service.name}.${operation.name}`);
      }
    }
    this.attached.set('tcp', true);
    return true;
  }

  attachWs(router) {
    if (!router?.command) return false;
    for (const service of this.contracts.list()) {
      for (const operation of service.operations.values()) {
        if (!operation.transports.includes('ws')) continue;
        const event = `microservice:${service.name}:${operation.name}`;
        router.command(event, async (request, response, context) => {
          let envelope = null;
          try {
            const payload = request?.payload ?? request?.body ?? request;
            envelope = this.envelope(service, operation, payload, request);
            const value = await this.dispatcher.dispatch(envelope, {
              transport: 'ws', request, response, context, signal: request?.signal,
            });
            const result = success(envelope, value);
            response?.ack?.(result);
            return value;
          } catch (error) {
            response?.error?.(error);
            response?.ack?.(failure(error, envelope));
            throw error;
          }
        }).name?.(`microservice.ws.${service.name}.${operation.name}`);
      }
    }
    this.attached.set('ws', true);
    return true;
  }

  attachUdp(router) {
    if (!router?.route) return false;
    for (const service of this.contracts.list()) {
      for (const operation of service.operations.values()) {
        if (!operation.transports.includes('udp')) continue;
        const route = `microservice.${service.name}.${operation.name}`;
        router.route(route, async (request, response, context) => {
          try {
            const payload = request?.body ?? request?.payload ?? request;
            const envelope = this.envelope(service, operation, payload, request);
            const value = await this.dispatcher.dispatch(envelope, {
              transport: 'udp', request, response, context, signal: request?.signal,
            });
            return respond(response, success(envelope, value));
          } catch (error) {
            return respond(response, failure(error));
          }
        }).name?.(`microservice.udp.${service.name}.${operation.name}`);
      }
    }
    this.attached.set('udp', true);
    return true;
  }

  envelope(service, operation, payload, request = {}) {
    if (payload?.schema) return payload;
    const metadata = request?.metadata || {};
    const headers = request?.headers || {};
    return createServiceEnvelope({
      service: service.name,
      serviceVersion: service.version,
      operation: operation.name,
      operationVersion: operation.version,
      kind: operation.kind,
      contractHash: service.contractHash,
      payload,
      messageId: request?.messageId || request?.id,
      attemptId: request?.attemptId || metadata.attemptId,
      requestId: request?.requestId || request?.id,
      correlationId: request?.correlationId || metadata.correlationId,
      causationId: request?.causationId || metadata.causationId,
      traceparent: request?.traceparent || metadata.traceparent,
      tracestate: request?.tracestate || metadata.tracestate,
      tenantId: request?.tenantId || request?.tenant?.id,
      principal: request?.user || request?.principal,
      idempotencyKey: headers['idempotency-key'] || metadata.idempotencyKey,
      deadlineAt: request?.deadlineAt || metadata.deadlineAt,
      metadata,
    });
  }

  health() {
    return {
      ok: true,
      ready: this.attached.size > 0,
      attached: Object.fromEntries(this.attached),
    };
  }

  async close() { this.attached.clear(); }
}

function success(envelope, value) {
  return {
    ok: true,
    delivery: 'acknowledged',
    value,
    messageId: envelope.id,
    attemptId: envelope.attemptId,
    requestId: envelope.requestId,
    correlationId: envelope.correlationId,
  };
}
function failure(error, envelope = null) {
  return {
    ok: false,
    delivery: error?.delivery || 'serverRejected',
    messageId: envelope?.id || null,
    attemptId: envelope?.attemptId || null,
    error: errorRecord(error),
  };
}
function respond(response, payload) {
  if (typeof response?.json === 'function') return response.json(payload);
  if (typeof response?.send === 'function') return response.send(payload);
  if (typeof response?.ack === 'function') return response.ack(payload);
  return payload;
}

export default ProtocolServiceBridge;
