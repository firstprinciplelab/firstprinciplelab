'use strict';

import { randomUUID } from 'node:crypto';
import { HeaderBag } from '../support/headers.js';
import { encodeRequestBody } from '../codecs/BodyEncoder.js';
import { Deadline, composeAbortSignal } from '../operation/Deadline.js';
import { HttpConfigurationError } from '../errors/index.js';
import { deepMerge } from '../support/object.js';

export async function createHttpRequest(configuration, input, dependencies = {}) {
  const config = normalizeInput(input);
  const merged = deepMerge(configuration.value || configuration, config);
  const url = resolveUrl(config.url || merged.url, config.baseURL ?? merged.baseURL, config.params ?? config.query);
  const headers = new HeaderBag(merged.headers).merge(config.headers || {});
  if (config.auth?.username != null || config.auth?.password != null) {
    headers.set('Authorization', `Basic ${Buffer.from(`${config.auth.username || ''}:${config.auth.password || ''}`).toString('base64')}`);
  }
  if (config.token != null && !headers.has('authorization')) headers.set('Authorization', `${config.tokenType || 'Bearer'} ${config.token}`);
  if (config.idempotencyKey != null && !headers.has('idempotency-key')) headers.set('Idempotency-Key', config.idempotencyKey);

  const timeout = { ...merged.timeout, ...(config.timeout && typeof config.timeout === 'object' ? config.timeout : {}) };
  if (typeof config.timeout === 'number' || typeof config.timeout === 'string') timeout.totalMs = Number(config.timeout) || merged.timeout.totalMs;
  const deadline = new Deadline(timeout.totalMs);
  const composed = composeAbortSignal([config.signal], deadline.cap(timeout.totalMs), 'total');
  const stringify = async (value) => {
    const pool = dependencies.jsonWorkers;
    const threshold = merged.workers?.json?.thresholdBytes || Number.POSITIVE_INFINITY;
    const estimate = estimateJsonBytes(value);
    if (pool?.options?.enabled && estimate >= threshold) return await pool.stringify(value, { signal: composed.signal });
    return JSON.stringify(value);
  };
  const body = await encodeRequestBody({ ...config, headers }, { maxRequestBytes: merged.limits.maxRequestBytes, stringify });

  return {
    id: config.id || randomUUID(),
    method: String(config.method || 'GET').toUpperCase(),
    url,
    headers: body.headers,
    body,
    responseType: String(config.responseType || merged.responseType || 'auto').toLowerCase(),
    throwHttpErrors: config.throwHttpErrors ?? merged.throwHttpErrors,
    validateStatus: typeof config.validateStatus === 'function' ? config.validateStatus : merged.validateStatus,
    decompress: config.decompress ?? merged.decompress,
    timeout,
    deadline,
    signal: composed.signal,
    signalOwner: composed,
    userSignal: config.signal || null,
    limits: { ...merged.limits, ...(config.limits || {}) },
    retry: deepMerge(merged.retry, config.retry || {}),
    redirects: deepMerge(merged.redirects, config.redirects || {}),
    cache: config.cache ?? merged.cache.enabled,
    cacheOptions: typeof config.cache === 'object' ? config.cache : {},
    transportName: String(config.transport || ((config.httpVersion === 2 || config.httpVersion === '2' || config.httpVersion === '2.0') ? 'http2' : (dependencies.defaultTransportName || merged.transport.default || 'http1'))),
    transportOptions: deepMerge(merged.transportOptions || {}, config.transportOptions || {}, config.tls ? { tls: config.tls } : {}),
    agent: config.agent || null,
    priority: Number(config.priority) || 0,
    queueWeight: Number(config.queueWeight) || body.length || 0,
    onUploadProgress: typeof config.onUploadProgress === 'function' ? config.onUploadProgress : null,
    onDownloadProgress: typeof config.onDownloadProgress === 'function' ? config.onDownloadProgress : null,
    sink: config.sink || null,
    beforeSending: typeof config.beforeSending === 'function' ? config.beforeSending : null,
    context: config.context && typeof config.context === 'object' ? { ...config.context } : {},
    tags: Array.isArray(config.tags) ? config.tags.map(String) : [],
    tenant: config.tenant ?? null,
    clientName: config.clientName || dependencies.clientName || 'default',
    original: config,
    createdAt: Date.now(),
  };
}

export function cloneHttpRequest(request, overrides = {}) {
  return {
    ...request,
    ...overrides,
    url: overrides.url ? (overrides.url instanceof URL ? overrides.url : new URL(overrides.url)) : new URL(request.url.href),
    headers: overrides.headers ? (overrides.headers instanceof HeaderBag ? overrides.headers : new HeaderBag(overrides.headers)) : request.headers.clone(),
    timeout: { ...request.timeout, ...(overrides.timeout || {}) },
    limits: { ...request.limits, ...(overrides.limits || {}) },
    retry: { ...request.retry, ...(overrides.retry || {}) },
    redirects: { ...request.redirects, ...(overrides.redirects || {}) },
    context: { ...request.context, ...(overrides.context || {}) },
  };
}

function normalizeInput(input) {
  if (typeof input === 'string' || input instanceof URL) return { url: input };
  if (!input || typeof input !== 'object') throw new HttpConfigurationError('HTTP request requires a URL or request configuration object.', { code: 'HTTP_REQUEST_INVALID' });
  return { ...input };
}

function resolveUrl(input, baseURL, params) {
  if (!input) throw new HttpConfigurationError('HTTP request URL is required.', { code: 'HTTP_URL_REQUIRED' });
  let url;
  try { url = input instanceof URL ? new URL(input.href) : baseURL ? new URL(String(input), String(baseURL)) : new URL(String(input)); }
  catch (cause) { throw new HttpConfigurationError(`Invalid HTTP URL '${input}'.`, { code: 'HTTP_URL_INVALID', cause }); }
  appendParams(url, params);
  return url;
}
function appendParams(url, params) {
  if (!params) return;
  if (params instanceof URLSearchParams) { for (const [key, value] of params) url.searchParams.append(key, value); return; }
  for (const [key, value] of Object.entries(params)) {
    if (value == null) continue;
    if (Array.isArray(value)) for (const item of value) url.searchParams.append(key, serializeParam(item));
    else url.searchParams.set(key, serializeParam(value));
  }
}
function serializeParam(value) { if (value instanceof Date) return value.toISOString(); if (typeof value === 'object') return JSON.stringify(value); return String(value); }
function estimateJsonBytes(value) { try { return Buffer.byteLength(JSON.stringify(value)); } catch { return 0; } }
