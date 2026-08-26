'use strict';

import { createServiceEnvelope } from '../envelope/ServiceEnvelope.js';
import { errorRecord } from '../support/safe.js';

export class ProtocolServiceBridge {
  constructor(options = {}) { this.dispatcher = options.dispatcher; this.contracts = options.contracts; this.attached = new Map(); }
  attachTcp(router) {
    if (!router?.rpc) return false;
    for (const service of this.contracts.list()) for (const operation of service.operations.values()) {
      if (!operation.transports.includes('tcp')) continue;
      const path = `/microservice/${service.name}/${operation.name}`;
      router.rpc('POST', path, async (request, response, context) => {
        try { const envelope = request?.body?.schema ? request.body : request?.payload?.schema ? request.payload : createServiceEnvelope({ service: service.name, operation: operation.name, kind: operation.kind, version: operation.version, contractHash: service.contractHash, payload: request?.body ?? request?.payload ?? request, requestId: request?.id, correlationId: request?.correlationId, tenantId: request?.tenantId, principal: request?.user, idempotencyKey: request?.headers?.['idempotency-key'] }); const value = await this.dispatcher.dispatch(envelope, { transport: 'tcp', request, response, context, signal: request?.signal }); return respond(response, { ok: true, value }); }
        catch (error) { return respond(response, { ok: false, error: errorRecord(error) }); }
      }).name?.(`microservice.tcp.${service.name}.${operation.name}`);
    }
    this.attached.set('tcp', true); return true;
  }
  attachWs(router) {
    if (!router?.command) return false;
    for (const service of this.contracts.list()) for (const operation of service.operations.values()) {
      if (!operation.transports.includes('ws')) continue;
      const event = `microservice:${service.name}:${operation.name}`;
      router.command(event, async (request, response, context) => {
        try { const payload = request?.payload ?? request?.body ?? request; const envelope = payload?.schema ? payload : createServiceEnvelope({ service: service.name, operation: operation.name, kind: operation.kind, version: operation.version, contractHash: service.contractHash, payload, requestId: request?.id, correlationId: request?.correlationId, tenantId: request?.tenantId, principal: request?.user, idempotencyKey: request?.metadata?.idempotencyKey }); const value = await this.dispatcher.dispatch(envelope, { transport: 'ws', request, response, context, signal: request?.signal }); response?.ack?.({ ok: true, value }); return value; }
        catch (error) { response?.error?.(error); response?.ack?.({ ok: false, error: errorRecord(error) }); throw error; }
      }).name?.(`microservice.ws.${service.name}.${operation.name}`);
    }
    this.attached.set('ws', true); return true;
  }
  attachUdp(router) {
    if (!router?.route) return false;
    for (const service of this.contracts.list()) for (const operation of service.operations.values()) {
      if (!operation.transports.includes('udp')) continue;
      const route = `microservice.${service.name}.${operation.name}`;
      router.route(route, async (request, response, context) => {
        try { const payload = request?.body ?? request; const envelope = payload?.schema ? payload : createServiceEnvelope({ service: service.name, operation: operation.name, kind: operation.kind, version: operation.version, contractHash: service.contractHash, payload, requestId: request?.id, correlationId: request?.correlationId, tenantId: request?.tenantId, principal: request?.user, idempotencyKey: request?.metadata?.idempotencyKey }); const value = await this.dispatcher.dispatch(envelope, { transport: 'udp', request, response, context, signal: request?.signal }); return respond(response, { ok: true, value }); }
        catch (error) { return respond(response, { ok: false, error: errorRecord(error) }); }
      }).name?.(`microservice.udp.${service.name}.${operation.name}`);
    }
    this.attached.set('udp', true); return true;
  }
  health() { return { ok: true, ready: this.attached.size > 0, attached: Object.fromEntries(this.attached) }; }
  async close() { this.attached.clear(); }
}
function respond(response, payload) { if (typeof response?.json === 'function') return response.json(payload); if (typeof response?.send === 'function') return response.send(payload); if (typeof response?.ack === 'function') return response.ack(payload); return payload; }
export default ProtocolServiceBridge;
