'use strict';

import HttpDefinition from './HttpDefinition.js';
import {
  deepFreeze,
  normalizeHttpMethod,
  normalizeHttpPath,
  normalizeId,
  normalizeMediaType,
  parseBytes,
  parseDuration,
  uniqueStrings,
} from '../support/index.js';

const ENDPOINT_KINDS = new Set(['page', 'api', 'resource', 'webhook', 'stream', 'sse', 'upload', 'download', 'internal']);
const RESPONSE_MODES = new Set(['json', 'html', 'markdown', 'stream', 'sse', 'ndjson', 'file', 'empty', 'text', 'binary']);
const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function normalizeSchema(schema) {
  if (schema == null) return null;
  if (typeof schema === 'function') return { type: 'runtime', name: schema.name || 'anonymous' };
  if (typeof schema === 'object') return deepFreeze({ ...schema });
  return { type: 'reference', value: String(schema) };
}

function normalizeRequest(value = {}) {
  return deepFreeze({
    contentTypes: uniqueStrings(value.contentTypes || []),
    maxBytes: parseBytes(value.maxBytes, 1024 * 1024, { min: 1 }),
    schema: normalizeSchema(value.schema),
    query: normalizeSchema(value.query),
    headers: normalizeSchema(value.headers),
    params: normalizeSchema(value.params),
  });
}

function normalizeResponse(value = {}) {
  const mode = String(value.mode || 'json').trim().toLowerCase();
  if (!RESPONSE_MODES.has(mode)) throw new TypeError(`Unsupported HTTP response mode [${mode}].`);
  return deepFreeze({
    status: Math.max(100, Math.min(599, Number(value.status) || 200)),
    mode,
    contentTypes: uniqueStrings(value.contentTypes || (mode === 'json' ? ['application/json'] : [])),
    maxBytes: parseBytes(value.maxBytes, mode === 'stream' || mode === 'sse' ? 0 : 8 * 1024 * 1024, { min: 0 }),
    schema: normalizeSchema(value.schema),
    headers: normalizeSchema(value.headers),
    errors: deepFreeze({ ...(value.errors || {}) }),
  });
}

function normalizeAuth(value = {}) {
  if (value === true) value = { required: true };
  return deepFreeze({
    required: value?.required === true,
    guard: value?.guard == null ? null : String(value.guard),
    ability: value?.ability == null ? null : String(value.ability),
    resource: value?.resource ?? null,
  });
}

function normalizeCache(value = {}) {
  return deepFreeze({
    enabled: value?.enabled === true,
    private: value?.private === true,
    ttlMs: parseDuration(value?.ttlMs, 0, { min: 0 }),
    staleWhileRevalidateMs: parseDuration(value?.staleWhileRevalidateMs, 0, { min: 0 }),
    staleIfErrorMs: parseDuration(value?.staleIfErrorMs, 0, { min: 0 }),
    vary: uniqueStrings(value?.vary || []),
    tags: uniqueStrings(value?.tags || []),
    etag: value?.etag !== false,
    lastModified: value?.lastModified === true,
  });
}

function normalizeIdempotency(value = {}) {
  return deepFreeze({
    required: value?.required === true,
    header: String(value?.header || 'idempotency-key').trim().toLowerCase(),
    ttlMs: parseDuration(value?.ttlMs, 0, { min: 0 }),
    scope: String(value?.scope || 'tenant-subject-route'),
    replayResponse: value?.replayResponse !== false,
  });
}

function normalizeSecurity(value = {}) {
  return deepFreeze({
    sameOrigin: value?.sameOrigin === true,
    cors: value?.cors ?? null,
    expose: value?.expose === true,
    csrf: value?.csrf === true,
    trustedProxy: value?.trustedProxy ?? null,
    hostPolicy: value?.hostPolicy ?? null,
  });
}

export class HttpEndpointDefinition extends HttpDefinition {
  static kind = 'endpoint';
  static name = null;
  static endpointKind = 'api';
  static method = 'GET';
  static path = '/';
  static middleware = Object.freeze([]);
  static session = false;
  static csrf = false;
  static timeoutMs = 30_000;
  static request = Object.freeze({ contentTypes: Object.freeze([]), maxBytes: 1024 * 1024, schema: null });
  static response = Object.freeze({ status: 200, mode: 'json', contentTypes: Object.freeze(['application/json']), maxBytes: 8 * 1024 * 1024, schema: null });
  static auth = Object.freeze({ required: false, guard: null, ability: null, resource: null });
  static rateLimit = null;
  static cache = Object.freeze({ enabled: false });
  static idempotency = Object.freeze({ required: false, header: 'idempotency-key', ttlMs: 0 });
  static security = Object.freeze({ sameOrigin: false, cors: null, expose: false });
  static client = Object.freeze({ expose: true, required: true });

  static describe() {
    const base = super.describe();
    const method = normalizeHttpMethod(this.method);
    const endpointKind = String(this.endpointKind || 'api').trim().toLowerCase();
    if (!ENDPOINT_KINDS.has(endpointKind)) throw new TypeError(`Unsupported HTTP endpoint kind [${endpointKind}].`);
    const session = this.session === true;
    const csrf = this.csrf === true || this.security?.csrf === true;
    if (csrf && !session) throw new TypeError(`HTTP endpoint [${base.id}] enables CSRF without session state.`);
    const idempotency = normalizeIdempotency(this.idempotency);
    if (idempotency.required && !MUTATING_METHODS.has(method)) {
      throw new TypeError(`HTTP endpoint [${base.id}] requires idempotency on a non-mutating method.`);
    }
    const request = normalizeRequest(this.request);
    const response = normalizeResponse(this.response);
    for (const mediaType of [...request.contentTypes, ...response.contentTypes]) normalizeMediaType(mediaType);
    return deepFreeze({
      ...base,
      name: normalizeId(this.name || base.id, 'HTTP route name'),
      endpointKind,
      method,
      path: normalizeHttpPath(this.path),
      middleware: uniqueStrings(this.middleware),
      session,
      csrf,
      timeoutMs: parseDuration(this.timeoutMs, 30_000, { min: 1 }),
      request,
      response,
      auth: normalizeAuth(this.auth),
      rateLimit: this.rateLimit ? deepFreeze({ ...this.rateLimit }) : null,
      cache: normalizeCache(this.cache),
      idempotency,
      security: normalizeSecurity({ ...(this.security || {}), csrf }),
      client: deepFreeze({
        expose: this.client?.expose !== false,
        required: this.client?.required !== false,
        target: String(this.client?.target || 'fetch'),
      }),
    });
  }

  static manifest() {
    const contract = this.describe();
    return deepFreeze({
      ...contract,
      variables: Object.fromEntries(Object.entries(contract.variables).map(([name, value]) => [name, {
        type: value.type,
        required: value.required,
        maxBytes: value.maxBytes,
        enum: value.enum,
        description: value.description,
      }])),
    });
  }

  static registerServer(router, handler, options = {}) {
    if (!router) throw new TypeError('A RawNode HTTP router is required.');
    const contract = this.describe();
    const method = contract.method.toLowerCase();
    if (typeof router[method] !== 'function') throw new TypeError(`Router does not support HTTP method [${contract.method}].`);
    const middleware = [...contract.middleware, ...(options.middleware || [])];
    router[method](contract.path, ...middleware, handler);
    router.name?.(contract.name);
    if (contract.session) router.usesSession?.();
    else router.withoutSession?.();
    router.meta?.({
      httpStudio: this.manifest(),
      contractId: contract.id,
      contractVersion: contract.version,
    });
    return router;
  }

  static registerClient(router, options = {}) {
    const contract = this.describe();
    if (!contract.client.expose) return null;
    if (!router || typeof router.request !== 'function') throw new TypeError('A RawNode ClientHttpRouter is required.');
    return router.request(contract.method, contract.path, {
      name: contract.name,
      timeoutMs: contract.timeoutMs,
      maxPayloadBytes: contract.request.maxBytes,
      maxResponseBytes: contract.response.maxBytes,
      tags: contract.tags,
      metadata: {
        httpStudio: true,
        endpointId: contract.id,
        contractVersion: contract.version,
        responseMode: contract.response.mode,
        idempotency: contract.idempotency,
      },
      ...options,
    });
  }
}

export default HttpEndpointDefinition;
