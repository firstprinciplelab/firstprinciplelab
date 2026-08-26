'use strict';

import { UNIVERSAL_PROTOCOL_VERSION, VALIDATION_MODE } from '../../universal/contracts.mjs';
import { UniversalValidationQueueError } from '../../universal/errors.mjs';
import { byteLength, createOperationId, stableId } from '../../universal/support.mjs';

export class RemoteValidationClient {
  constructor(options = {}) {
    this.endpoint = options.endpoint || '/__rawnode/validator/validate';
    this.transport = options.transport || 'http';
    this.fetch = options.fetch || globalThis.fetch?.bind(globalThis);
    this.ws = options.ws || null;
    this.live = options.live || globalThis.RawNode?.live || globalThis.rawnode?.live || null;
    this.timeoutMs = Math.max(1, Number(options.timeoutMs || 10_000));
    this.maxInflight = Math.max(1, Number(options.maxInflight || 32));
    this.maxPayloadBytes = Math.max(1, Number(options.maxPayloadBytes || 512 * 1024));
    this.headers = { accept: 'application/json', 'content-type': 'application/json', ...(options.headers || {}) };
    this.credentials = options.credentials || 'same-origin';
    this.inflight = new Map();
    this.stats = { submitted: 0, completed: 0, failed: 0, aborted: 0, rejected: 0, stale: 0 };
  }

  async validate(request = {}, options = {}) {
    if (this.inflight.size >= this.maxInflight) { this.stats.rejected++; throw new UniversalValidationQueueError(`Remote validation inflight limit (${this.maxInflight}) exceeded.`); }
    const operationId = String(request.operationId || createOperationId('remote-validation'));
    const envelope = { protocolVersion: UNIVERSAL_PROTOCOL_VERSION, kind: 'rawnode.validator.request', operationId, requestId: request.requestId || null, schemaId: request.schemaId || request.id, schemaBuildId: request.schemaBuildId || request.buildId || null, revision: request.revision ?? null, fieldMask: request.fieldMask || null, mode: request.mode || VALIDATION_MODE.HYBRID, locale: request.locale || null, tenantId: request.tenantId || null, deadlineMs: request.deadlineMs || this.timeoutMs, data: request.data || {} };
    const body = JSON.stringify(envelope);
    const bytes = byteLength(body);
    if (bytes > this.maxPayloadBytes) { this.stats.rejected++; throw new UniversalValidationQueueError(`Remote validation payload exceeds ${this.maxPayloadBytes} bytes.`, { code: 'VALIDATION_REMOTE_PAYLOAD_TOO_LARGE', details: { bytes, maximum: this.maxPayloadBytes } }); }
    const controller = new AbortController();
    const external = options.signal || request.signal;
    const onAbort = () => controller.abort(external.reason);
    external?.addEventListener?.('abort', onAbort, { once: true });
    const timer = setTimeout(() => controller.abort(Object.assign(new Error('Remote validation timed out.'), { code: 'VALIDATION_REMOTE_TIMEOUT' })), Number(request.timeoutMs || this.timeoutMs));
    const record = { operationId, revision: envelope.revision, controller, startedAt: Date.now() };
    this.inflight.set(operationId, record); this.stats.submitted++;
    try {
      const response = await this.dispatch(envelope, body, { ...options, signal: controller.signal });
      this.stats.completed++;
      return normalizeRemoteResponse(response, envelope);
    } catch (error) { if (controller.signal.aborted) this.stats.aborted++; else this.stats.failed++; throw error; }
    finally { clearTimeout(timer); external?.removeEventListener?.('abort', onAbort); this.inflight.delete(operationId); }
  }

  async dispatch(envelope, body, options) {
    if (typeof this.transport === 'function') return await this.transport(envelope, options);
    if (this.transport === 'websocket' || this.transport === 'ws') return await this.dispatchWebSocket(envelope, options);
    if (this.transport === 'live') return await this.dispatchLive(envelope, options);
    if (!this.fetch) throw new Error('Fetch is unavailable for HTTP remote validation.');
    const response = await this.fetch(this.endpoint, { method: 'POST', headers: this.headers, body, credentials: this.credentials, signal: options.signal });
    let payload = null;
    try { payload = await response.json(); } catch {}
    if (!response.ok || payload?.ok === false) { const error = new Error(payload?.error?.message || `Remote validation failed with status ${response.status}.`); error.code = payload?.error?.code || 'VALIDATION_REMOTE_FAILED'; error.status = response.status; error.payload = payload; throw error; }
    return payload;
  }
  async dispatchWebSocket(envelope, options) {
    const client = options.ws || this.ws || globalThis.RawNode?.ws || globalThis.rawnode?.ws;
    if (typeof client?.request === 'function') return await client.request('validator:validate', envelope, { signal: options.signal, timeoutMs: this.timeoutMs });
    if (typeof client?.emitAsync === 'function') return await client.emitAsync('validator:validate', envelope, { signal: options.signal });
    throw new Error('Configured WebSocket client does not expose request() or emitAsync().');
  }
  async dispatchLive(envelope, options) {
    const live = options.live || this.live;
    if (typeof live?.validate === 'function') return await live.validate(envelope, { signal: options.signal });
    if (typeof live?.call === 'function') return await live.call('validator:validate', envelope, { signal: options.signal });
    if (typeof live?.dispatch === 'function') return await live.dispatch('validator:validate', envelope, { signal: options.signal });
    throw new Error('RawNode Live does not expose validate(), call(), or dispatch().');
  }
  cancel(operationId, reason = 'Remote validation cancelled.') { const record = this.inflight.get(String(operationId)); if (!record) return false; record.controller.abort(Object.assign(new Error(reason), { code: 'VALIDATION_REMOTE_CANCELLED' })); return true; }
  cancelAll(reason = 'Remote validation client closed.') { for (const id of [...this.inflight.keys()]) this.cancel(id, reason); }
  cacheKey(request) { return stableId({ schemaId: request.schemaId, buildId: request.schemaBuildId, fieldMask: request.fieldMask, data: request.data }, 'remote-validation'); }
  snapshot() { return { endpoint: this.endpoint, transport: typeof this.transport === 'string' ? this.transport : 'custom', inflight: this.inflight.size, maxInflight: this.maxInflight, maxPayloadBytes: this.maxPayloadBytes, stats: { ...this.stats } }; }
  close() { this.cancelAll(); }
}


export function normalizeRemoteResponse(response, request = {}) {
  if (!response || typeof response !== 'object') return response;
  const source = response.result && typeof response.result === 'object' ? response.result : response;
  const valid = response.valid ?? source.valid ?? source.isValid ?? false;
  return {
    ...source,
    valid: Boolean(valid),
    isValid: Boolean(source.isValid ?? valid),
    authority: response.authority || source.authority || 'authoritative',
    operationId: response.operationId || source.operationId || request.operationId || null,
    requestId: response.requestId || source.requestId || request.requestId || null,
    schemaId: response.schemaId || source.schemaId || request.schemaId || null,
    schemaBuildId: response.schemaBuildId || source.schemaBuildId || request.schemaBuildId || null,
    revision: response.revision ?? source.revision ?? request.revision ?? null,
    retryable: response.retryable === true || source.retryable === true,
    serverTiming: response.serverTiming || source.serverTiming || null,
    pending: Array.isArray(source.pending) ? source.pending : [],
    issues: Array.isArray(source.issues) ? source.issues : [],
    errors: source.errors || {},
  };
}

export default RemoteValidationClient;
