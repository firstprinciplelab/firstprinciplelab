'use strict';

const { promisify } = require('node:util');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const { Readable } = require('node:stream');
const LegacyAxiosBase = require('./LegacyAxiosBase.cjs');

const gzip = promisify(zlib.gzip);
const gunzip = promisify(zlib.gunzip);
let enterpriseModulePromise = null;
function enterprise() { return enterpriseModulePromise ||= import('../../enterprise/index.js'); }

class LegacyAxios extends LegacyAxiosBase {
  constructor(...args) {
    super(...args);
    this._enterpriseConfig = Object.assign({}, ...args.filter((value) => value && typeof value === 'object' && !Array.isArray(value)));
    this._enterpriseClientPromise = null;
    this._responseCache = new Map();
    this._historyLimits = { events: Infinity, channels: Infinity, valuesPerName: Infinity };
    for (const name of Object.getOwnPropertyNames(LegacyAxios.prototype)) {
      if (name !== 'constructor' && typeof this[name] === 'function') this[name] = this[name].bind(this);
    }
  }

  async modern(options = null) {
    if (options) {
      const { createHttpClient } = await enterprise();
      return createHttpClient({ config: { profile: 'compat', ...this._enterpriseConfig, ...options } });
    }
    if (!this._enterpriseClientPromise) {
      this._enterpriseClientPromise = enterprise().then(({ createHttpClient }) => createHttpClient({
        name: 'legacy',
        config: {
          profile: 'compat',
          ...this._enterpriseConfig,
          security: {
            allowPrivateNetworks: true,
            allowLoopback: true,
            ...(this._enterpriseConfig.security || {}),
          },
          compatibility: {
            legacyMethods: true,
            legacyEvents: true,
            legacyDataOnlyResponses: true,
            legacyStringErrors: true,
            ...(this._enterpriseConfig.compatibility || {}),
          },
        },
      }));
    }
    return await this._enterpriseClientPromise;
  }

  async request(configOrMethod, url, data, options = {}) {
    const client = await this.modern();
    if (configOrMethod && typeof configOrMethod === 'object') return await client.request(configOrMethod);
    return await client.send(configOrMethod, url, data, options);
  }

  async get(items = 'users', url = 'https://dummyjson.com', fn = () => {}, options = {}, data = []) {
    let target;
    let callback = fn;
    let requestOptions = options;
    let accumulator = data;
    if (isAbsoluteUrl(items)) {
      target = String(items);
      if (typeof url === 'function') { callback = url; requestOptions = isObject(fn) ? fn : {}; accumulator = Array.isArray(options) ? options : []; }
      else if (isObject(url)) { requestOptions = url; callback = typeof fn === 'function' ? fn : () => {}; accumulator = Array.isArray(options) ? options : []; }
      else if (url == null) { requestOptions = {}; }
    } else target = `${String(url).replace(/\/$/, '')}/${String(items).replace(/^\//, '')}`;
    return await this._legacyCall('GET', target, undefined, callback, requestOptions, 'get', 'get-error', accumulator, 'array');
  }

  async GET(url, fn = () => {}, data = []) { return await this._legacyCall('GET', url, undefined, fn, {}, 'GET', 'GET-error', data, 'array'); }
  async post(url = '', data = {}, fn = () => {}, headers = { 'Content-Type': 'application/json' }, datum = '') { return await this._legacyCall('POST', url, data, fn, { headers }, 'post', 'error', datum, 'string'); }
  async POST(url = '', data = {}, fn = () => {}, headers = { 'Content-Type': 'application/json' }, datum = []) { return await this._legacyCall('POST', url, data, fn, { headers }, 'POST', 'error', datum, 'array'); }
  async put(url = '', data = {}, fn = () => {}, headers = { 'Content-Type': 'application/json' }, datum = '') { return await this._legacyCall('PUT', url, data, fn, { headers }, 'put', 'error', datum, 'string'); }
  async PUT(url = '', data = {}, fn = () => {}, headers = { 'Content-Type': 'application/json' }, datum = []) { return await this._legacyCall('PUT', url, data, fn, { headers }, 'PUT', 'error', datum, 'array'); }
  async delete(url = '', fn = () => {}, headers = { 'Content-Type': 'application/json' }, datum = '') { return await this._legacyCall('DELETE', url, undefined, fn, { headers }, 'delete', 'error', datum, 'string'); }
  async DELETE(url = '', fn = () => {}, headers = { 'Content-Type': 'application/json' }, datum = '') { return await this._legacyCall('DELETE', url, undefined, fn, { headers }, 'DELETE', 'error', datum, 'string'); }

  async apiRequest(items = 'users', url = 'https://dummyjson.com', options = {}, fn = () => {}, data = []) {
    const method = options?.method || 'GET';
    return await this._legacyCall(method, url, options?.body, fn, options || {}, 'apiRequest', 'apiRequest-error', data, 'array');
  }
  async apiREQUEST(url, options = {}, fn = () => {}, data = []) {
    const method = options?.method || 'GET';
    return await this._legacyCall(method, url, options?.body, fn, options || {}, 'apiREQUEST', 'apiREQUEST-error', data, 'array');
  }

  async _legacyCall(method, url, body, callback, options, successEvent, errorEvent, accumulator, accumulatorType) {
    const cb = typeof callback === 'function' ? callback : () => {};
    try {
      const client = await this.modern();
      const config = {
        ...(options || {}),
        method,
        url,
        headers: options?.headers || {},
        throwHttpErrors: false,
        responseType: options?.responseType || 'auto',
      };
      if (body !== undefined) {
        if (Buffer.isBuffer(body) || typeof body === 'string' || body?.pipe) config.body = body;
        else config.json = body;
      }
      if (options?.timeout != null && typeof options.timeout !== 'object') config.timeout = { totalMs: options.timeout };
      const response = await client.request(config);
      const raw = response.rawBody || (Buffer.isBuffer(response.data) ? response.data : Buffer.from(response.data == null ? '' : typeof response.data === 'string' ? response.data : JSON.stringify(response.data)));
      const received = accumulatorType === 'array'
        ? (Array.isArray(accumulator) ? (accumulator.push(raw), accumulator) : [raw])
        : `${typeof accumulator === 'string' ? accumulator : ''}${raw.toString()}`;
      this.emit(successEvent, response.data);
      cb(null, response.data, received);
      return response.data;
    } catch (error) {
      const value = this._legacyErrorValue(error);
      this._legacyEmitError(errorEvent, value, error);
      if (errorEvent === 'error' && method === 'DELETE' && successEvent === 'delete') cb(value, error, null, null);
      else cb(value, null, null);
      throw value;
    }
  }

  _legacyErrorValue(error) {
    return this._enterpriseConfig?.compatibility?.legacyStringErrors === false ? error : (error?.message || error);
  }
  _legacyEmitError(event, value, error) {
    if (event === 'error' && this.listenerCount('error') === 0) this.emit('request-error', error || value);
    else this.emit(event, value);
  }

  fns(resolve = () => {}, reject = () => {}) {
    return (protocol = 'https', url, fn = () => {}) => async (options = {}, data = []) => {
      try {
        const target = isAbsoluteUrl(url) ? url : `${String(protocol).replace(/:$/, '')}://${url}`;
        const value = await this._legacyCall('GET', target, undefined, fn, options, 'get', 'get-error', data, 'array');
        resolve(value);
        return value;
      } catch (error) { reject(error); throw error; }
    };
  }

  getFromIterable(iterable = {}, options = { objectMode: true, autoDestroy: true }) {
    const normalized = { objectMode: true, autoDestroy: true, ...(options || {}) };
    if (normalized.objectMode === true) delete normalized.encoding;
    return Readable.from(iterable, normalized);
  }

  enableCompression(enable = true) { this.compressionEnabled = enable === true; return this; }
  async compressData(data) { if (!this.compressionEnabled) return data; return await gzip(Buffer.isBuffer(data) ? data : Buffer.from(typeof data === 'string' ? data : JSON.stringify(data))); }
  async decompressData(data) { if (!this.compressionEnabled) return data; return await gunzip(Buffer.from(data)); }

  encryptData(data, key) {
    const secret = crypto.createHash('sha256').update(Buffer.isBuffer(key) ? key : Buffer.from(String(key))).digest();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', secret, iv);
    const ciphertext = Buffer.concat([cipher.update(typeof data === 'string' ? data : JSON.stringify(data), 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `rnax2.${iv.toString('base64url')}.${tag.toString('base64url')}.${ciphertext.toString('base64url')}`;
  }
  decryptData(encryptedData, key) {
    const parts = String(encryptedData).split('.');
    if (parts.length !== 4 || parts[0] !== 'rnax2') throw new Error('Unsupported RawNode Axios encrypted payload format.');
    const secret = crypto.createHash('sha256').update(Buffer.isBuffer(key) ? key : Buffer.from(String(key))).digest();
    const decipher = crypto.createDecipheriv('aes-256-gcm', secret, Buffer.from(parts[1], 'base64url'));
    decipher.setAuthTag(Buffer.from(parts[2], 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(parts[3], 'base64url')), decipher.final()]).toString('utf8');
  }

  async executeMiddlewareQueueWithRetry(middlewares, context, done, retryCount = 0, maxRetries = this.maxRetries || 3) {
    try { return await this.executeMiddlewareQueue(middlewares, context, done); }
    catch (error) {
      if (retryCount >= maxRetries) throw error;
      await new Promise((resolve) => { const timer = setTimeout(resolve, this.retryDelay || 500); timer.unref?.(); });
      return await this.executeMiddlewareQueueWithRetry(middlewares, context, done, retryCount + 1, maxRetries);
    }
  }

  async cacheResponse(url, duration = 60_000) {
    const cached = this._responseCache.get(url);
    if (cached && cached.expiresAt > Date.now()) return cached.value;
    const value = await this.get(url);
    this._responseCache.set(url, { value, expiresAt: Date.now() + Math.max(0, Number(duration) || 0) });
    return value;
  }
  async conditionalCache(url, duration = 60_000) {
    if (typeof this.cacheCondition === 'function' && !this.cacheCondition(url)) return await this.get(url);
    return await this.cacheResponse(url, duration);
  }

  setHistoryLimits(options = {}) {
    this._historyLimits = {
      events: Number.isFinite(options.events) ? Math.max(0, options.events) : this._historyLimits.events,
      channels: Number.isFinite(options.channels) ? Math.max(0, options.channels) : this._historyLimits.channels,
      valuesPerName: Number.isFinite(options.valuesPerName) ? Math.max(0, options.valuesPerName) : this._historyLimits.valuesPerName,
    };
    return this;
  }
  storeEvent(eventName, data) { boundedStore(this.eventHistory, eventName, data, this._historyLimits.events, this._historyLimits.valuesPerName); }
  storeChannelData(channel, data) { boundedStore(this.channelHistory, channel, data, this._historyLimits.channels, this._historyLimits.valuesPerName); }

  async close() {
    for (const timer of this.eventThrottleTimers?.values?.() || []) clearTimeout(timer);
    this.eventThrottleTimers?.clear?.();
    this._responseCache.clear();
    const client = this._enterpriseClientPromise ? await this._enterpriseClientPromise.catch(() => null) : null;
    await client?.close?.();
    return this;
  }
  health() { return this._enterpriseClientPromise ? this._enterpriseClientPromise.then((client) => client.health.check()) : { ok: true, live: true, ready: true, state: 'legacy-idle' }; }
  diagnostics() { return this._enterpriseClientPromise ? this._enterpriseClientPromise.then((client) => client.diagnostics()) : { state: 'legacy-idle', methods: Object.getOwnPropertyNames(LegacyAxiosBase.prototype).filter((name) => name !== 'constructor') }; }

  _destroy(error, callback = () => {}) { this.close().then(() => callback(error || null), (closeError) => callback(closeError)); }
}

function boundedStore(map, key, value, maxNames, maxValues) {
  if (!map.has(key)) {
    if (map.size >= maxNames) map.delete(map.keys().next().value);
    map.set(key, []);
  }
  const values = map.get(key);
  values.push(value);
  while (values.length > maxValues) values.shift();
}
function isAbsoluteUrl(value) { return /^(?:https?):\/\//i.test(String(value || '')); }
function isObject(value) { return value && typeof value === 'object' && !Array.isArray(value); }

module.exports = LegacyAxios;
module.exports.LegacyAxios = LegacyAxios;
module.exports.Axios = LegacyAxios;
