'use strict';

import { EventEmitter, once } from 'node:events';
import { AsyncLocalStorage } from 'node:async_hooks';
import { channel } from 'node:diagnostics_channel';
import { performance } from 'node:perf_hooks';
import { AxiosConfiguration } from '../foundation/AxiosConfiguration.js';
import { createHttpRequest, cloneHttpRequest } from './HttpRequest.js';
import { HttpResponse } from './HttpResponse.js';
import { RequestBuilder } from './RequestBuilder.js';
import { HeaderBag } from '../support/headers.js';
import { decodeResponseBody } from '../codecs/BodyDecoder.js';
import { InterceptorManager } from '../pipeline/InterceptorManager.js';
import { RequestScheduler } from '../scheduler/RequestScheduler.js';
import { RetryPolicy } from '../resilience/RetryPolicy.js';
import { RetryBudget } from '../resilience/RetryBudget.js';
import { CircuitBreakerRegistry } from '../resilience/CircuitBreaker.js';
import { MemoryHttpCache } from '../cache/MemoryHttpCache.js';
import { OutboundSecurityPolicy } from '../security/OutboundSecurityPolicy.js';
import { Redactor } from '../security/Redactor.js';
import { HttpMetrics } from '../observability/HttpMetrics.js';
import { FlightRecorder } from '../observability/FlightRecorder.js';
import { HttpHealth } from '../observability/HttpHealth.js';
import { JsonWorkerPool } from '../workers/JsonWorkerPool.js';
import { TransportRegistry } from '../transport/TransportRegistry.js';
import { DeliveryState } from '../operation/DeliveryState.js';
import { abortableSleep } from '../operation/Deadline.js';
import {
  AxiosError,
  HttpAbortError,
  HttpClosedError,
  HttpConfigurationError,
  HttpRedirectError,
  HttpStatusError,
  normalizeHttpError,
} from '../errors/index.js';

const REQUEST_CHANNEL = channel('rawnode.axios.request');
const RESPONSE_CHANNEL = channel('rawnode.axios.response');
const ERROR_CHANNEL = channel('rawnode.axios.error');
const RETRY_CHANNEL = channel('rawnode.axios.retry');
const REDIRECT_CODES = new Set([301, 302, 303, 307, 308]);
const SENSITIVE_REDIRECT_HEADERS = ['authorization', 'proxy-authorization', 'cookie', 'host'];


const CONFIG_OPTION_KEYS = new Set([
  'profile', 'default', 'baseURL', 'headers', 'responseType', 'throwHttpErrors',
  'validateStatus', 'decompress', 'timeout', 'limits', 'transport', 'scheduler',
  'retry', 'redirects', 'circuitBreaker', 'cache', 'security', 'observability',
  'workers', 'compatibility', 'clients', 'transportOptions',
]);

function isTransport(value) { return !!value && typeof value.request === 'function'; }
function isTransportRegistry(value) { return !!value && typeof value.get === 'function' && typeof value.register === 'function'; }
function isScheduler(value) { return !!value && typeof value.run === 'function' && typeof value.snapshot === 'function'; }
function isHttpCache(value) {
  return !!value
    && typeof value.get === 'function'
    && typeof value.set === 'function'
    && typeof value.eligible === 'function'
    && typeof value.key === 'function'
    && typeof value.coalesce === 'function';
}
function isSecurityPolicy(value) { return !!value && typeof value.validate === 'function'; }
function isMetrics(value) { return !!value && typeof value.increment === 'function' && typeof value.snapshot === 'function'; }
function isFlightRecorder(value) { return !!value && typeof value.record === 'function' && typeof value.latest === 'function'; }
function isInterceptors(value) { return !!value && typeof value.run === 'function' && typeof value.recover === 'function'; }
function isRetryPolicy(value) { return !!value && typeof value.classify === 'function'; }
function isRetryBudget(value) { return !!value && typeof value.allowRetry === 'function' && typeof value.recordInitial === 'function'; }
function isCircuitRegistry(value) { return !!value && typeof value.get === 'function' && typeof value.snapshot === 'function'; }
function isJsonWorkerPool(value) { return !!value && typeof value.stringify === 'function' && typeof value.snapshot === 'function'; }
function isRedactor(value) { return !!value && typeof value.request === 'function' && typeof value.url === 'function'; }
function isHealth(value) { return !!value && typeof value.check === 'function'; }

function configurationFromOptions(options) {
  const configuration = {};
  for (const [key, value] of Object.entries(options || {})) {
    if (!CONFIG_OPTION_KEYS.has(key)) continue;
    if (key === 'transport' && isTransport(value)) continue;
    if (key === 'scheduler' && isScheduler(value)) continue;
    if (key === 'cache' && isHttpCache(value)) continue;
    if (key === 'security' && isSecurityPolicy(value)) continue;
    configuration[key] = value;
  }
  return configuration;
}

export class HttpClient extends EventEmitter {
  constructor(options = {}) {
    super();
    this.configuration = options.configuration instanceof AxiosConfiguration
      ? options.configuration
      : new AxiosConfiguration(options.config || configurationFromOptions(options));
    const config = this.configuration.value;
    this.name = options.name || 'default';
    this.state = 'ready';
    this.createdAt = Date.now();
    this.context = new AsyncLocalStorage();
    this.activeOperations = new Map();
    this.closePromise = null;
    this.macros = new Map();
    this.plugins = new Map();
    this.frozen = false;

    this.logger = options.logger || null;
    this.events = options.events || null;
    this.redactor = isRedactor(options.redactor) ? options.redactor : new Redactor({ queryKeys: config.security.redactQuery });
    this.metrics = isMetrics(options.metrics) ? options.metrics : new HttpMetrics(config.observability);
    this.flightRecorder = isFlightRecorder(options.flightRecorder) ? options.flightRecorder : new FlightRecorder({ historyLimit: config.observability.historyLimit });
    this.interceptors = isInterceptors(options.interceptors) ? options.interceptors : new InterceptorManager({ errorPolicy: config.profile === 'production' ? 'isolate' : 'propagate' });
    this.scheduler = isScheduler(options.scheduler) ? options.scheduler : new RequestScheduler(config.scheduler);
    this.retryPolicy = isRetryPolicy(options.retryPolicy) ? options.retryPolicy : new RetryPolicy(config.retry);
    this.retryBudget = isRetryBudget(options.retryBudget) ? options.retryBudget : new RetryBudget(config.retry.budget);
    this.circuits = isCircuitRegistry(options.circuits) ? options.circuits : new CircuitBreakerRegistry(config.circuitBreaker);
    this.cache = isHttpCache(options.cache) ? options.cache : new MemoryHttpCache(config.cache);
    this.security = isSecurityPolicy(options.security) ? options.security : new OutboundSecurityPolicy({ ...config.security, ...config.limits });
    this.jsonWorkers = isJsonWorkerPool(options.jsonWorkers) ? options.jsonWorkers : new JsonWorkerPool(config.workers.json);
    this.transports = isTransportRegistry(options.transports) ? options.transports : new TransportRegistry({ ...config.transport, http2: config.transport.http2 });
    if (isTransport(options.transport)) {
      const transportName = options.transportName || config.transport.default || 'http1';
      this.transports.register(transportName, options.transport, { replace: true, owned: options.ownsTransport === true });
      this.transports.defaultName = transportName;
    }
    this.health = isHealth(options.health) ? options.health : new HttpHealth(this);

    const maxListeners = config.compatibility?.maxListeners;
    if (Number.isFinite(maxListeners)) this.setMaxListeners(maxListeners);
  }

  pending(options = {}) { return new RequestBuilder(this, options); }
  withOptions(options = {}) { return this.pending(options); }
  withHeaders(headers = {}) { return this.pending().withHeaders(headers); }
  replaceHeaders(headers = {}) { return this.pending().replaceHeaders(headers); }
  accept(value) { return this.pending().accept(value); }
  acceptJson() { return this.pending().acceptJson(); }
  asJson() { return this.pending().asJson(); }
  asForm() { return this.pending().asForm(); }
  withToken(token, type = 'Bearer') { return this.pending().withToken(token, type); }
  withBasicAuth(username, password = '') { return this.pending().withBasicAuth(username, password); }
  timeout(value) { return this.pending().timeout(value); }
  connectTimeout(value) { return this.pending().connectTimeout(value); }
  retry(maxAttempts, delay, when) { return this.pending().retry(maxAttempts, delay, when); }
  baseUrl(value) { return this.pending().baseUrl(value); }
  beforeSending(callback) { return this.pending().beforeSending(callback); }

  get(url, options = {}) { return this.request({ ...options, method: 'GET', url }); }
  head(url, options = {}) { return this.request({ ...options, method: 'HEAD', url }); }
  options(url, options = {}) { return this.request({ ...options, method: 'OPTIONS', url }); }
  post(url, data = undefined, options = {}) { return this.request(withData({ ...options, method: 'POST', url }, data)); }
  put(url, data = undefined, options = {}) { return this.request(withData({ ...options, method: 'PUT', url }, data)); }
  patch(url, data = undefined, options = {}) { return this.request(withData({ ...options, method: 'PATCH', url }, data)); }
  delete(url, data = undefined, options = {}) { return this.request(withData({ ...options, method: 'DELETE', url }, data)); }
  send(method, url, data = undefined, options = {}) { return this.request(withData({ ...options, method, url }, data)); }

  async request(input, options = undefined) {
    if (this.state !== 'ready') throw new HttpClosedError(`HTTP client '${this.name}' is ${this.state}.`);
    const normalized = typeof input === 'string' || input instanceof URL ? { ...(options || {}), url: input } : { ...(input || {}) };
    const request = await createHttpRequest(this.configuration, { ...normalized, clientName: this.name }, { jsonWorkers: this.jsonWorkers, clientName: this.name, defaultTransportName: this.transports.defaultName });
    const operation = {
      id: request.id,
      request,
      startedAt: performance.now(),
      delivery: DeliveryState.NOT_ADMITTED,
      attempts: 0,
      redirects: [],
      controller: request.signalOwner,
    };
    this.activeOperations.set(request.id, operation);
    this.metrics.increment('requests_started');
    this.metrics.gauge('active_requests', this.activeOperations.size);
    this.metrics.method(request.method);

    const execute = async () => {
      let effectiveRequest = await this.interceptors.run('request', request, this._interceptorContext(operation));
      if (effectiveRequest.beforeSending) {
        const result = await effectiveRequest.beforeSending(effectiveRequest, this);
        if (result) effectiveRequest = result;
      }
      this._publish('request', { request: this.redactor.request(effectiveRequest) });
      return await this._requestWithCache(effectiveRequest, operation);
    };

    let response;
    try {
      response = await this.context.run({ requestId: request.id, client: this.name, request }, execute);
      const duration = performance.now() - operation.startedAt;
      this.metrics.increment('requests_completed');
      this.metrics.observeDuration(duration);
      this.metrics.status(response.status);
      if (duration >= this.configuration.value.observability.slowMs) this.metrics.increment('slow_requests');
      response = await this.interceptors.run('response', response, this._interceptorContext(operation));
      this._publish('response', { request: this.redactor.request(request), response: safeResponse(response), durationMs: duration });
      this.flightRecorder.record({ type: 'response', requestId: request.id, method: request.method, url: this.redactor.url(request.url), status: response.status, attempts: response.attempts, durationMs: duration, fromCache: response.fromCache });
      this._assertStatus(request, response);
      return response;
    } catch (error) {
      const normalizedError = normalizeHttpError(error, { request, requestId: request.id, delivery: operation.delivery });
      this.metrics.increment('requests_failed');
      this.metrics.error(normalizedError.code);
      const recovered = await this.interceptors.recover(normalizedError, this._interceptorContext(operation));
      if (recovered.recovered) return recovered.value;
      this._publish('error', { request: this.redactor.request(request), error: normalizedError.toJSON?.() || { message: normalizedError.message } });
      this.flightRecorder.record({ type: 'error', requestId: request.id, method: request.method, url: this.redactor.url(request.url), code: normalizedError.code, attempts: operation.attempts, delivery: operation.delivery });
      throw recovered.error || normalizedError;
    } finally {
      const streaming = response?.stream?.() || (response?.data && typeof response.data.pipe === 'function');
      if (streaming) {
        const cleanup = () => this._finishOperation(request.id, request);
        streaming.once?.('end', cleanup);
        streaming.once?.('close', cleanup);
        streaming.once?.('error', cleanup);
      } else this._finishOperation(request.id, request);
    }
  }

  async _requestWithCache(request, operation) {
    const cacheLookup = this.cache.get(request);
    const parseOptions = this._parseOptions(request);
    if (cacheLookup.state === 'fresh') {
      this.metrics.increment('cache_hits');
      return await HttpResponse.fromCache(cacheLookup.entry, request, { ...parseOptions, cacheState: 'fresh' });
    }
    if (cacheLookup.state !== 'bypass' && cacheLookup.state !== 'miss') this.metrics.increment('cache_stale');
    else if (cacheLookup.state === 'miss') this.metrics.increment('cache_misses');

    let effective = request;
    if (cacheLookup.entry) effective = cloneHttpRequest(request, { headers: request.headers.clone().merge(this.cache.validators(cacheLookup.entry), { replace: false }) });
    const run = async () => {
      try {
        let response = await this._executeOperation(effective, operation);
        if (response.status === 304 && cacheLookup.entry) {
          const entry = this.cache.revalidated(cacheLookup.entry, response);
          response = await HttpResponse.fromCache(entry, request, { ...parseOptions, attempts: operation.attempts, redirects: operation.redirects, cacheState: 'revalidated' });
        } else if (response.rawBody) this.cache.set(request, response, request.cacheOptions);
        return response;
      } catch (error) {
        if (cacheLookup.entry && cacheLookup.entry.staleIfErrorUntil > Date.now()) {
          this.metrics.increment('cache_stale_if_error');
          return await HttpResponse.fromCache(cacheLookup.entry, request, { ...parseOptions, attempts: operation.attempts, redirects: operation.redirects, cacheState: 'stale-if-error' });
        }
        throw error;
      }
    };
    if (this.configuration.value.cache.coalesce && this.cache.eligible(request) && request.responseType !== 'stream' && !request.userSignal) {
      const response = await this.cache.coalesce(this.cache.key(request), run);
      return response instanceof HttpResponse && !response.stream() ? response.clone({ request, requestId: request.id }) : response;
    }
    return await run();
  }

  async _executeOperation(request, operation) {
    const policy = new RetryPolicy(request.retry);
    this.retryBudget.recordInitial(request.url.origin);
    let lastError = null;
    let lastResponse = null;
    for (let attempt = 1; attempt <= policy.options.maxAttempts; attempt++) {
      request.deadline.assert('total');
      operation.attempts = attempt;
      operation.delivery = DeliveryState.QUEUED;
      const attemptContext = this._interceptorContext(operation, { attempt });
      let attemptRequest = cloneHttpRequest(request, { attempt });
      attemptRequest = await this.interceptors.run('attempt', attemptRequest, attemptContext);
      try {
        const response = await this._sendWithRedirects(attemptRequest, operation, attempt);
        lastResponse = response;
        const customWhen = typeof request.retry?.when === 'function' ? await request.retry.when(null, response, attemptRequest, attempt) : undefined;
        const decision = customWhen === false ? { retry: false, reason: 'custom-rejected' }
          : customWhen === true ? { retry: true, reason: 'custom', delayMs: policy.delay(attempt, response.header('retry-after')) }
            : policy.classify({ request: attemptRequest, response, attempt, delivery: operation.delivery, replayable: attemptRequest.body.replayable });
        if (!decision.retry) return response;
        if (!this.retryBudget.allowRetry(attemptRequest.url.origin)) { this.metrics.increment('retry_budget_exhausted'); return response; }
        await this._beforeRetry(attemptRequest, operation, attempt, decision, null, response);
      } catch (error) {
        lastError = normalizeHttpError(error, { request: attemptRequest, requestId: request.id, delivery: operation.delivery });
        const customWhen = typeof request.retry?.when === 'function' ? await request.retry.when(lastError, null, attemptRequest, attempt) : undefined;
        const decision = customWhen === false ? { retry: false, reason: 'custom-rejected' }
          : customWhen === true ? { retry: true, reason: 'custom', delayMs: policy.delay(attempt) }
            : policy.classify({ request: attemptRequest, error: lastError, attempt, delivery: operation.delivery, replayable: attemptRequest.body.replayable });
        if (!decision.retry || !this.retryBudget.allowRetry(attemptRequest.url.origin)) throw lastError;
        await this._beforeRetry(attemptRequest, operation, attempt, decision, lastError, null);
      }
    }
    if (lastResponse) return lastResponse;
    throw lastError || new AxiosError('HTTP request failed without a response.', { code: 'HTTP_REQUEST_FAILED' });
  }

  async _beforeRetry(request, operation, attempt, decision, error, response) {
    const delay = Math.min(decision.delayMs || 0, request.deadline.remaining());
    this.metrics.increment('retries');
    const payload = { requestId: request.id, attempt, nextAttempt: attempt + 1, delayMs: delay, reason: decision.reason, error: error?.code || null, status: response?.status || null };
    this._publish('retry', payload);
    await abortableSleep(delay, request.signal);
    operation.delivery = DeliveryState.QUEUED;
  }

  async _sendWithRedirects(request, operation, attempt) {
    let current = request;
    const redirects = [];
    const maxRedirects = Math.min(current.redirects.max ?? current.limits.maxRedirects, current.limits.maxRedirects);
    for (let redirectCount = 0;; redirectCount++) {
      const transport = this.transports.get(current.transportName);
      const validated = await this.security.validate(current.url, { signal: current.signal, skipDns: transport.isFake === true });
      if (current.url.searchParams.size > current.limits.maxQueryParameters) throw new HttpConfigurationError(`URL exceeds ${current.limits.maxQueryParameters} query parameters.`, { code: 'HTTP_QUERY_PARAMETER_LIMIT' });
      const origin = current.url.origin;
      const circuit = this.circuits.get(origin);
      circuit.beforeRequest();
      const started = performance.now();
      let raw;
      try {
        raw = await this.scheduler.run(origin, async () => {
          operation.delivery = DeliveryState.CONNECTING;
          const transportContext = {
            lookup: validated.lookup,
            get delivery() { return operation.delivery; },
            set delivery(value) { operation.delivery = value; },
          };
          return await transport.request(current, transportContext);
        }, { signal: current.signal, priority: current.priority, weight: current.queueWeight, queueTimeoutMs: current.timeout.queueMs });
        operation.delivery = DeliveryState.RESPONSE_HEADERS;
      } catch (error) {
        circuit.recordFailure(performance.now() - started);
        throw error;
      }
      const duration = performance.now() - started;
      if (raw.status >= 500 || raw.status === 429) circuit.recordFailure(duration); else circuit.recordSuccess(duration);

      const location = raw.headers.get('location');
      if (current.redirects.enabled && REDIRECT_CODES.has(raw.status) && location) {
        if (redirectCount >= maxRedirects) {
          raw.stream.destroy();
          throw new HttpRedirectError(`HTTP redirect limit of ${maxRedirects} exceeded.`, { code: 'HTTP_REDIRECT_LIMIT', details: { redirects } });
        }
        await drain(raw.stream, current.signal);
        const nextUrl = new URL(location, current.url);
        if (current.url.protocol === 'https:' && nextUrl.protocol === 'http:' && !current.redirects.allowProtocolDowngrade) {
          throw new HttpRedirectError('HTTPS to HTTP redirect downgrade is forbidden.', { code: 'HTTP_REDIRECT_DOWNGRADE_FORBIDDEN', details: { from: current.url.href, to: nextUrl.href } });
        }
        const redirected = rewriteForRedirect(current, raw.status, nextUrl);
        const entry = { status: raw.status, from: current.url.href, to: nextUrl.href, method: redirected.method };
        redirects.push(entry);
        operation.redirects.push(entry);
        this.metrics.increment('redirects');
        current = await this.interceptors.run('redirect', redirected, this._interceptorContext(operation, { attempt, redirect: entry }));
        continue;
      }

      const decoded = await decodeResponseBody(raw, current, this._parseOptions(current));
      operation.delivery = DeliveryState.ACKNOWLEDGED;
      const timings = { ...raw.timings, total: performance.now() - started };
      return new HttpResponse({
        status: raw.status,
        statusText: raw.statusText,
        headers: raw.headers,
        trailers: raw.trailers,
        data: decoded.data,
        rawBody: decoded.rawBody,
        url: raw.url,
        request: current,
        requestId: current.id,
        attempts: attempt,
        redirects,
        timings,
        bytesReceived: decoded.bytesReceived,
        rawBytesReceived: decoded.rawBytesReceived,
        httpVersion: raw.httpVersion,
        responseType: decoded.responseType,
      });
    }
  }

  _parseOptions(request) {
    return {
      maxResponseBytes: request.limits.maxResponseBytes,
      maxDecompressedBytes: request.limits.maxDecompressedBytes,
      maxCompressionRatio: request.limits.maxCompressionRatio,
      jsonWorkers: this.jsonWorkers,
      jsonThresholdBytes: this.configuration.value.workers.json.thresholdBytes,
      signal: request.signal,
      onDownloadProgress: request.onDownloadProgress,
    };
  }

  _assertStatus(request, response) {
    const validate = request.validateStatus;
    if (typeof validate === 'function') {
      if (!validate(response.status, response)) throw new HttpStatusError(response);
      return;
    }
    if (request.throwHttpErrors && !response.successful()) throw new HttpStatusError(response);
  }

  async pool(requests, options = {}) {
    const entries = Array.isArray(requests) ? requests.map((value, index) => [index, value]) : Object.entries(requests || {});
    const concurrency = Math.max(1, Number(options.concurrency) || entries.length || 1);
    const results = Array.isArray(requests) ? new Array(entries.length) : {};
    const errors = [];
    let cursor = 0;
    await Promise.all(Array.from({ length: Math.min(concurrency, entries.length) }, async () => {
      while (cursor < entries.length) {
        const [key, entry] = entries[cursor++];
        try {
          const value = typeof entry === 'function' ? await entry(this) : await this.request(entry);
          results[key] = value;
        } catch (error) {
          if (options.settle === true) results[key] = { status: 'rejected', reason: error };
          else errors.push({ key, error });
        }
      }
    }));
    if (errors.length) throw new AggregateError(errors.map((entry) => entry.error), `HTTP pool failed for ${errors.length} request(s).`);
    return results;
  }

  macro(name, handler, options = {}) {
    if (this.frozen) throw new HttpConfigurationError('HTTP client is frozen.', { code: 'HTTP_CLIENT_FROZEN' });
    const key = String(name);
    if ((key in this || this.macros.has(key)) && options.replace !== true) throw new HttpConfigurationError(`HTTP client macro '${key}' already exists.`, { code: 'HTTP_MACRO_DUPLICATE' });
    if (typeof handler !== 'function') throw new TypeError('HTTP client macro must be a function.');
    this.macros.set(key, handler);
    Object.defineProperty(this, key, { configurable: true, enumerable: false, value: (...args) => handler.call(this, ...args) });
    return this;
  }

  use(plugin, options = {}) {
    if (this.frozen) throw new HttpConfigurationError('HTTP client is frozen.', { code: 'HTTP_CLIENT_FROZEN' });
    const installer = typeof plugin === 'function' ? plugin : plugin?.install;
    if (typeof installer !== 'function') throw new TypeError('HTTP client plugin must be a function or expose install().');
    const name = options.name || plugin?.name || `plugin:${this.plugins.size + 1}`;
    if (this.plugins.has(name) && options.replace !== true) throw new HttpConfigurationError(`HTTP plugin '${name}' is already installed.`, { code: 'HTTP_PLUGIN_DUPLICATE' });
    const cleanup = installer(this, options);
    this.plugins.set(name, { plugin, cleanup });
    return this;
  }

  freeze() { this.frozen = true; this.interceptors.freeze(); return this; }
  abortAll(reason = new HttpAbortError('All HTTP operations were aborted.')) { for (const operation of this.activeOperations.values()) operation.controller.abort(reason); return this.activeOperations.size; }

  async drain(timeoutMs = 30_000) {
    if (!this.activeOperations.size) return true;
    const started = Date.now();
    while (this.activeOperations.size && Date.now() - started < timeoutMs) await new Promise((resolve) => setTimeout(resolve, 10));
    return this.activeOperations.size === 0;
  }

  async close(options = {}) {
    if (this.closePromise) return await this.closePromise;
    this.state = 'closing';
    this.closePromise = (async () => {
      this.scheduler.close();
      const drained = await this.drain(Number(options.timeoutMs) || 10_000);
      if (!drained || options.force === true) this.abortAll(new HttpClosedError('HTTP client closed before active operations completed.'));
      for (const { cleanup } of this.plugins.values()) { try { await cleanup?.(); } catch {} }
      await Promise.allSettled([this.transports.close(), this.jsonWorkers.close(), this.cache.close?.()]);
      this.state = 'closed';
      this.removeAllListeners();
      return this.health.check();
    })();
    return await this.closePromise;
  }
  destroy() { this.abortAll(); this.transports.destroy?.(); this.scheduler.close({ abortActive: true }); this.state = 'destroyed'; }
  async [Symbol.asyncDispose]() { await this.close(); }

  diagnostics() {
    return {
      name: this.name,
      state: this.state,
      uptimeMs: Date.now() - this.createdAt,
      configuration: this.configuration.toJSON(),
      activeOperations: this.activeOperations.size,
      scheduler: this.scheduler.snapshot(),
      retryBudget: this.retryBudget.snapshot(),
      circuits: this.circuits.snapshot(),
      cache: this.cache.snapshot?.() || null,
      transports: this.transports.diagnostics(),
      workers: this.jsonWorkers.snapshot(),
      interceptors: this.interceptors.list(),
      plugins: [...this.plugins.keys()],
      macros: [...this.macros.keys()],
      metrics: this.metrics.snapshot(),
      flightRecorder: this.flightRecorder.latest(20),
    };
  }

  _finishOperation(id, request) {
    if (!this.activeOperations.delete(id)) return;
    request.signalOwner?.cleanup?.();
    this.metrics.gauge('active_requests', this.activeOperations.size);
  }
  _interceptorContext(operation, extra = {}) { return { client: this, operation, metrics: this.metrics, logger: this.logger, ...extra, onInterceptorError: (error) => this._emitSafe('interceptorError', error) }; }
  _publish(type, payload) {
    const config = this.configuration.value.observability;
    if (config.diagnosticsChannel) {
      const target = type === 'request' ? REQUEST_CHANNEL : type === 'response' ? RESPONSE_CHANNEL : type === 'retry' ? RETRY_CHANNEL : ERROR_CHANNEL;
      if (target.hasSubscribers) target.publish(payload);
    }
    if (config.emitEvents) this._emitSafe(type, payload);
  }
  _emitSafe(event, payload) { if (event === 'error' && this.listenerCount('error') === 0) return this.emit('clientError', payload); return this.emit(event, payload); }
}

function withData(config, data) {
  if (data === undefined) return config;
  if (config.json !== undefined || config.form !== undefined || config.body !== undefined || config.multipart !== undefined) return config;
  if (data && typeof data === 'object' && !Buffer.isBuffer(data) && typeof data.pipe !== 'function' && !(data instanceof URLSearchParams)) return { ...config, json: data };
  return { ...config, body: data };
}

function rewriteForRedirect(request, status, nextUrl) {
  let method = request.method;
  let body = request.body;
  const headers = request.headers.clone();
  if (status === 303 && method !== 'HEAD' || ((status === 301 || status === 302) && method === 'POST' && !request.redirects.preservePost301302)) {
    method = 'GET';
    body = { source: null, length: 0, replayable: true, create: () => null, headers };
    headers.delete('content-length');
    headers.delete('content-type');
    headers.delete('transfer-encoding');
  } else if (!body.replayable) {
    throw new HttpRedirectError('Redirect requires replaying a non-replayable request body.', { code: 'HTTP_REDIRECT_BODY_NOT_REPLAYABLE' });
  }
  if (nextUrl.origin !== request.url.origin && request.redirects.stripSensitiveHeadersOnCrossOrigin) for (const name of SENSITIVE_REDIRECT_HEADERS) headers.delete(name);
  return cloneHttpRequest(request, { url: nextUrl, method, body, headers });
}

async function drain(stream, signal) {
  if (stream.readableEnded || stream.destroyed) return;
  stream.resume();
  try { await Promise.race([once(stream, 'end'), once(stream, 'close'), once(stream, 'error').then(([error]) => { throw error; }), signal ? once(signal, 'abort').then(() => { throw signal.reason instanceof Error ? signal.reason : new HttpAbortError(); }) : new Promise(() => {})]); }
  catch (error) { stream.destroy(); throw error; }
}
function safeResponse(response) { return { status: response.status, statusText: response.statusText, headers: response.headers.toObject(), url: response.url, requestId: response.requestId, attempts: response.attempts, redirects: response.redirects.length, fromCache: response.fromCache, bytesReceived: response.bytesReceived, timings: response.timings }; }
