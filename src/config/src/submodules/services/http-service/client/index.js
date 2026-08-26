'use strict';
import http from "http";
import https from "https";
import zlib from "zlib";
import HookManager from "../hooks/index.js";
import Metrics from "../metrics/index.js";
import * as __ns_timers_promises from "timers/promises";
import { URL } from "url";
import { pipeline } from "stream";
import { performance } from "perf_hooks";
import { InMemoryCache } from "../cache/index.js";
import { TokenBucket } from "../rate/index.js";
import { Circuit } from "../circuit/index.js";
import { TimeoutError, PolicyViolationError, OversizeError, RetryExhaustedError, CircuitOpenError, RateLimitedError } from "../errors/index.js";

// moved import for http// moved import for https// moved import for zlib// moved import for { URL }// moved import for { pipeline }// moved import for { performance }const delay = __ns_timers_promises.setTimeout;
// moved import for { InMemoryCache }// moved import for { TokenBucket }// moved import for { Circuit }// moved import for HookManager// moved import for Metrics
// moved import for { TimeoutError, PolicyViolationError, OversizeError, RetryExhaustedError, CircuitOpenError, RateLimitedError }

function createAgents(opts) {
  const keepAlive = opts.keepAlive !== false;
  const maxSockets = typeof opts.maxSockets === 'number' && opts.maxSockets > 0 ? opts.maxSockets : 64;
  const maxFreeSockets = typeof opts.maxFreeSockets === 'number' && opts.maxFreeSockets >= 0 ? opts.maxFreeSockets : 16;
  const keepAliveMsecs = typeof opts.keepAliveMsecs === 'number' && opts.keepAliveMsecs > 0 ? opts.keepAliveMsecs : 1000;

  const httpAgent = new http.Agent({
    keepAlive: keepAlive,
    keepAliveMsecs: keepAliveMsecs,
    maxSockets: maxSockets,
    maxFreeSockets: maxFreeSockets
  });
  const httpsAgent = new https.Agent({
    keepAlive: keepAlive,
    keepAliveMsecs: keepAliveMsecs,
    maxSockets: maxSockets,
    maxFreeSockets: maxFreeSockets,
    minVersion: (opts.tls && typeof opts.tls.minVersion === 'string') ? opts.tls.minVersion : 'TLSv1.3',
    rejectUnauthorized: (opts.tls && typeof opts.tls.rejectUnauthorized === 'boolean') ? opts.tls.rejectUnauthorized : true,
    ca: opts.tls && opts.tls.ca ? opts.tls.ca : undefined,
    cert: opts.tls && opts.tls.cert ? opts.tls.cert : undefined,
    key: opts.tls && opts.tls.key ? opts.tls.key : undefined
  });

  return { httpAgent: httpAgent, httpsAgent: httpsAgent };
}

function isIdempotent(method, explicit) {
  if (explicit === true) return true;
  const m = String(method || 'GET').toUpperCase();
  if (m === 'GET' || m === 'HEAD' || m === 'OPTIONS') return true;
  return false;
}

function computeBackoff(baseDelay, attempt, maxDelay) {
  const exp = Math.min(baseDelay * Math.pow(2, attempt - 1), maxDelay);
  const jitter = Math.floor((exp / 2) + Math.random() * (exp / 2));
  return jitter;
}

function parseRetryAfter(headerValue, nowMs) {
  if (typeof headerValue !== 'string' || headerValue.length === 0) return 0;
  const seconds = parseInt(headerValue, 10);
  if (Number.isFinite(seconds) === true) return Math.max(seconds * 1000, 0);
  const date = Date.parse(headerValue);
  if (Number.isFinite(date) === true) {
    const ms = date - nowMs;
    return ms > 0 ? ms : 0;
  }
  return 0;
}

function shouldRetryOn(statusCode) {
  if (statusCode === 429 || statusCode === 503 || statusCode === 408) return true;
  return false;
}

function isCompressed(headers) {
  const enc = (headers['content-encoding'] || headers['Content-Encoding'] || '').toLowerCase();
  if (enc === 'gzip' || enc === 'deflate' || enc === 'br') return true;
  return false;
}

function makeDecompressStream(headers) {
  const enc = (headers['content-encoding'] || headers['Content-Encoding'] || '').toLowerCase();
  if (enc === 'gzip') return zlib.createGunzip();
  if (enc === 'deflate') return zlib.createInflate();
  if (enc === 'br') return zlib.createBrotliDecompress();
  return null;
}

function headersSize(rawHeaders) {
  if (Array.isArray(rawHeaders) === false) return 0;
  let total = 0;
  for (let i = 0; i < rawHeaders.length; i += 1) {
    total += Buffer.byteLength(String(rawHeaders[i]), 'utf8');
  }
  return total;
}

function aggregateBodyWithCap(readable, cap, signal, onBytes) {
  return new Promise(function (resolve, reject) {
    let size = 0;
    const chunks = [];
    let done = false;

    function finish(err, buf) {
      if (done === true) return;
      done = true;
      if (signal && typeof signal.removeEventListener === 'function') {
        try { signal.removeEventListener('abort', onAbort); } catch (_) {}
      }
      if (err) reject(err); else resolve(buf);
    }

    function onAbort() {
      try { readable.destroy(new Error('aborted')); } catch (_) {}
    }

    if (signal && signal.aborted === true) {
      finish(new Error('aborted'));
      return;
    }
    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
    }

    readable.on('data', function (chunk) {
      size += chunk.length;
      if (typeof onBytes === 'function') {
        try { onBytes(chunk.length, size); } catch (_) {}
      }
      if (cap > 0 && size > cap) {
        finish(new OversizeError(cap, size));
        try { readable.destroy(); } catch (_) {}
        return;
      }
      chunks.push(chunk);
    });
    readable.on('end', function () {
      finish(null, Buffer.concat(chunks));
    });
    readable.on('error', function (err) {
      finish(err);
    });
    readable.on('close', function () {
      // if already finished, ignore
    });
  });
}

function redactHeaderKey(k) {
  const lower = String(k || '').toLowerCase();
  if (lower === 'authorization' || lower === 'proxy-authorization' || lower === 'x-api-key' || lower === 'cookie' || lower === 'set-cookie') return true;
  return false;
}

function DefaultLogger() {
  this.info = function () {};
  this.warn = function () {};
  this.error = function () {};
}

function Client(opts) {
  const o = opts || {};
  this.logger = o.logger || new DefaultLogger();
  this.metrics = new Metrics(o.metricsRegistry || null);
  this.hooks = new HookManager(this.logger);

  this.keepAlive = o.keepAlive !== false;
  this.maxRetries = typeof o.maxRetries === 'number' && o.maxRetries >= 0 ? o.maxRetries : 2;
  this.baseDelayMs = typeof o.baseDelayMs === 'number' && o.baseDelayMs > 0 ? o.baseDelayMs : 200;
  this.maxDelayMs = typeof o.maxDelayMs === 'number' && o.maxDelayMs > 0 ? o.maxDelayMs : 2000;
  this.jitter = o.jitter === false ? false : true;

  this.connectTimeout = typeof o.connectTimeout === 'number' && o.connectTimeout >= 0 ? o.connectTimeout : 2000;
  this.headersTimeout = typeof o.headersTimeout === 'number' && o.headersTimeout >= 0 ? o.headersTimeout : 5000;
  this.bodyTimeout = typeof o.bodyTimeout === 'number' && o.bodyTimeout >= 0 ? o.bodyTimeout : 15000;

  this.maxResponseBytes = typeof o.maxResponseBytes === 'number' && o.maxResponseBytes > 0 ? o.maxResponseBytes : (8 * 1024 * 1024);
  this.maxJSONBytes = typeof o.maxJSONBytes === 'number' && o.maxJSONBytes > 0 ? o.maxJSONBytes : (2 * 1024 * 1024);
  this.maxHeaderBytes = typeof o.maxHeaderBytes === 'number' && o.maxHeaderBytes > 0 ? o.maxHeaderBytes : (32 * 1024);

  this.cache = o.cache || new InMemoryCache({ defaultTtlMs: 300000 });

  this.redact = typeof o.redact === 'function' ? o.redact : redactHeaderKey;

  this.rate = { perHost: { capacity: 100, refillPerSec: 50 } };
  if (o.rate && o.rate.perHost && typeof o.rate.perHost.capacity === 'number' && typeof o.rate.perHost.refillPerSec === 'number') {
    this.rate.perHost.capacity = o.rate.perHost.capacity;
    this.rate.perHost.refillPerSec = o.rate.perHost.refillPerSec;
  }
  this.tokenBuckets = new Map();

  this.circuitOpts = {
    failureThreshold: (o.circuit && typeof o.circuit.failureThreshold === 'number') ? o.circuit.failureThreshold : 5,
    coolDownMs: (o.circuit && typeof o.circuit.coolDownMs === 'number') ? o.circuit.coolDownMs : 30000,
    halfOpenMax: (o.circuit && typeof o.circuit.halfOpenMax === 'number') ? o.circuit.halfOpenMax : 2
  };
  this.circuits = new Map();

  const agents = createAgents(o);
  this.httpAgent = agents.httpAgent;
  this.httpsAgent = agents.httpsAgent;

  this.tls = o.tls || {};
}

Client.prototype._bucketFor = function _bucketFor(host) {
  let b = this.tokenBuckets.get(host);
  if (b === undefined) {
    b = new TokenBucket(this.rate.perHost.capacity, this.rate.perHost.refillPerSec);
    this.tokenBuckets.set(host, b);
  }
  return b;
};

Client.prototype._circuitFor = function _circuitFor(host) {
  let c = this.circuits.get(host);
  if (c === undefined) {
    c = new Circuit(this.circuitOpts);
    this.circuits.set(host, c);
  }
  return c;
};

Client.prototype._chooseModule = function _chooseModule(urlObj) {
  return urlObj.protocol === 'https:' ? https : http;
};

Client.prototype._applyDeadline = function _applyDeadline(deadlineMs, base) {
  if (typeof deadlineMs !== 'number' || deadlineMs <= 0) return base;
  const now = Date.now();
  const remain = deadlineMs - now;
  if (remain <= 0) return 1;
  return Math.min(base, remain);
};

Client.prototype._decompressIfNeeded = function _decompressIfNeeded(res) {
  const dec = makeDecompressStream(res.headers || {});
  if (dec === null) return res;
  const p = {};
  p.statusCode = res.statusCode;
  p.headers = res.headers;
  p.raw = res;
  p.pipe = function (dest) { return pipeline(res, dec, dest, function () {}); };
  p.on = function (ev, fn) { dec.on(ev, fn); return p; };
  p.once = function (ev, fn) { dec.once(ev, fn); return p; };
  p.resume = function () { dec.resume(); return p; };
  p.read = function (size) { return dec.read(size); };
  return dec;
};

Client.prototype._buildHeaders = function _buildHeaders(input) {
  const headers = Object.assign({}, input || {});
  if (headers['accept'] === undefined) headers['accept'] = 'application/json, */*;q=0.8';
  if (headers['accept-encoding'] === undefined) headers['accept-encoding'] = 'gzip, br';
  return headers;
};

Client.prototype._isSensitiveDowngrade = function _isSensitiveDowngrade(fromUrl, toUrl, sensitive) {
  if (sensitive !== true) return false;
  if (fromUrl.startsWith('https:') && toUrl.startsWith('http:')) return true;
  return false;
};

Client.prototype._requestOnce = function _requestOnce(opts, attempt) {
  const self = this;
  const o = opts;
  const u = new URL(o.url);
  const mod = this._chooseModule(u);
  const headers = this._buildHeaders(o.headers);
  const method = (o.method || 'GET').toUpperCase();

  const reqOpts = {
    protocol: u.protocol,
    hostname: u.hostname,
    port: u.port,
    path: u.pathname + (u.search || ''),
    method: method,
    headers: headers,
    agent: u.protocol === 'https:' ? this.httpsAgent : this.httpAgent,
    timeout: 0
  };

  if (u.protocol === 'https:' && this.tls) {
    if (typeof this.tls.rejectUnauthorized === 'boolean') reqOpts.rejectUnauthorized = this.tls.rejectUnauthorized;
    if (typeof this.tls.minVersion === 'string') reqOpts.minVersion = this.tls.minVersion;
    if (this.tls.ca) reqOpts.ca = this.tls.ca;
    if (this.tls.cert) reqOpts.cert = this.tls.cert;
    if (this.tls.key) reqOpts.key = this.tls.key;
  }

  const start = performance.now();

  return new Promise(function (resolve, reject) {
    let connectTimer = null;
    let headersTimer = null;
    let bodyTimer = null;
    let finished = false;

    function cleanup() {
      if (connectTimer) { clearTimeout(connectTimer); connectTimer = null; }
      if (headersTimer) { clearTimeout(headersTimer); headersTimer = null; }
      if (bodyTimer) { clearTimeout(bodyTimer); bodyTimer = null; }
      if (o.signal && typeof o.signal.removeEventListener === 'function') {
        try { o.signal.removeEventListener('abort', onAbort); } catch (_) {}
      }
    }

    function endWith(err, resObj) {
      if (finished === true) return;
      finished = true;
      cleanup();
      if (err) reject(err); else resolve(resObj);
    }

    function onAbort() {
      endWith(new Error('aborted'));
      try { req.destroy(new Error('aborted')); } catch (_) {}
    }

    const req = mod.request(reqOpts, function (res) {
      if (headersTimer) { clearTimeout(headersTimer); headersTimer = null; }

      // header size safety
      try {
        const rawSize = headersSize(res.rawHeaders || []);
        if (self.maxHeaderBytes > 0 && rawSize > self.maxHeaderBytes) {
          endWith(new PolicyViolationError('headers too large (' + String(rawSize) + ' bytes)'));
          try { req.destroy(); } catch (_) {}
          return;
        }
      } catch (_) {}

      // handle redirects
      const status = res.statusCode || 0;
      if (status >= 300 && status < 400 && res.headers && typeof res.headers.location === 'string' && o.maxRedirects > 0) {
        const loc = res.headers.location;
        const nextUrl = new URL(loc, u).toString();
        if (self._isSensitiveDowngrade(u.toString(), nextUrl, o.sensitive) === true) {
          endWith(new PolicyViolationError('HTTPS to HTTP redirect blocked for sensitive request'));
          try { req.destroy(); } catch (_) {}
          return;
        }
        const ctxRedirect = { attempt: attempt, from: u.toString(), to: nextUrl };
        self.hooks.run('onRedirect', ctxRedirect);

        const nextOpts = Object.assign({}, o);
        nextOpts.url = nextUrl;
        nextOpts.maxRedirects = o.maxRedirects - 1;
        // method preservation
        if (status === 301 || status === 302) {
          if (isIdempotent(method, o.idempotent) === true) {
            // keep method
          } else {
            nextOpts.method = 'GET';
            delete nextOpts.body;
            delete nextOpts.json;
          }
        } else if (status === 303) {
          nextOpts.method = 'GET';
          delete nextOpts.body;
          delete nextOpts.json;
        } else if (status === 307 || status === 308) {
          // preserve method and body
        }
        res.resume(); // discard body
        endWith(null, { redirect: true, next: nextOpts });
        return;
      }

      resolve({ res: res, timings: { start: start, headersAt: performance.now() } });
    });

    req.on('error', function (err) {
      endWith(err);
    });

    // connect timeout
    const ct = self._applyDeadline(o.deadlineMs, self.connectTimeout);
    if (ct > 0) {
      connectTimer = setTimeout(function () {
        endWith(new TimeoutError('connect', 'connect timeout (' + String(ct) + ' ms)'));
        try { req.destroy(); } catch (_) {}
      }, ct);
    }

    // headers timeout
    const ht = self._applyDeadline(o.deadlineMs, self.headersTimeout);
    if (ht > 0) {
      headersTimer = setTimeout(function () {
        endWith(new TimeoutError('headers', 'headers timeout (' + String(ht) + ' ms)'));
        try { req.destroy(); } catch (_) {}
      }, ht);
    }

    // attach abort
    if (o.signal) {
      if (o.signal.aborted === true) {
        onAbort();
        return;
      }
      o.signal.addEventListener('abort', onAbort, { once: true });
    }

    // request body
    if (o.body !== undefined && o.body !== null) {
      if (o.json === true && typeof o.body === 'object' && Buffer.isBuffer(o.body) === false && typeof o.body.pipe !== 'function') {
        const payload = Buffer.from(JSON.stringify(o.body), 'utf8');
        if (req.getHeader('content-type') === undefined) {
          req.setHeader('content-type', 'application/json; charset=utf-8');
        }
        req.setHeader('content-length', String(payload.length));
        req.write(payload);
        req.end();
      } else if (Buffer.isBuffer(o.body) === true) {
        req.setHeader('content-length', String(o.body.length));
        req.write(o.body);
        req.end();
      } else if (typeof o.body.pipe === 'function') {
        o.body.pipe(req);
      } else {
        // string or other
        const buf = Buffer.from(String(o.body), 'utf8');
        req.setHeader('content-length', String(buf.length));
        req.write(buf);
        req.end();
      }
    } else {
      req.end();
    }
  });
};

Client.prototype.request = async function request(opts) {
  const o = Object.assign({
    method: 'GET',
    headers: {},
    body: undefined,
    json: false,
    signal: undefined,
    deadlineMs: 0,
    sensitive: false,
    idempotent: false,
    h2: false,
    maxRedirects: 5
  }, opts || {});

  const u = new URL(o.url);
  const hostKey = u.hostname + ':' + String(u.port || (u.protocol === 'https:' ? 443 : 80));
  const bucket = this._bucketFor(hostKey);
  const circuit = this._circuitFor(hostKey);

  // local rate limit
  const rt = bucket.tryRemove(1);
  if (rt.allowed === false) {
    this.metrics.inc('http_retries_total', { reason: 'rate_limited' }, 1);
    throw new RateLimitedError(hostKey, rt.waitMs);
  }

  // circuit breaker
  if (circuit.allow() === false) {
    this.hooks.run('onCircuitOpen', { host: hostKey });
    this.metrics.inc('http_circuit_open_total', { host: hostKey }, 1);
    throw new CircuitOpenError(hostKey);
  }

  const ctx = { method: o.method, url: o.url, headers: o.headers, attempt: 0 };
  this.hooks.run('beforeRequest', ctx);

  // caching pre-headers
  let cacheEntry = null;
  if (o.method.toUpperCase() === 'GET') {
    cacheEntry = this.cache.get('GET', o.url);
    if (cacheEntry !== null) {
      if (cacheEntry.etag) o.headers['if-none-match'] = cacheEntry.etag;
      if (cacheEntry.lastModified) o.headers['if-modified-since'] = cacheEntry.lastModified;
    }
  }

  let attempt = 0;
  let lastErr = null;
  let lastRes = null;
  let fromCache = false;

  while (attempt < (this.maxRetries + 1)) {
    attempt += 1;

    const once = await this._requestOnce(o, attempt).catch(function (e) { return { error: e }; });
    if (once && once.redirect === true) {
      // follow redirect immediately without counting as retry attempt
      Object.assign(o, once.next);
      continue;
    }
    if (once && once.error) {
      lastErr = once.error;
      if (isIdempotent(o.method, o.idempotent) === false) break;
      if ((attempt - 1) >= this.maxRetries) break;
      const delayMs = computeBackoff(this.baseDelayMs, attempt, this.maxDelayMs);
      this.hooks.run('onRetry', { error: lastErr, attempt: attempt, delayMs: delayMs });
      this.metrics.inc('http_retries_total', { reason: String(lastErr.code || 'error') }, 1);
      await delay(delayMs);
      continue;
    }

    const res = once.res;
    lastRes = res;

    // 304 from origin -> use cache
    if (res.statusCode === 304 && cacheEntry !== null) {
      fromCache = true;
      this.hooks.run('onCacheHit', { url: o.url, status: 304 });
      this.metrics.inc('http_cache_hits_total', { status: 304 }, 1);
      const result = {
        status: cacheEntry.status || 200,
        headers: cacheEntry.headers || {},
        body: cacheEntry.body,
        stream: undefined,
        timings: { start: once.timings.start, headersAt: once.timings.headersAt, doneAt: performance.now() },
        attempts: attempt,
        fromCache: true
      };
      circuit.onSuccess();
      this.hooks.run('afterResponse', { url: o.url, status: result.status, attempts: attempt, fromCache: true });
      return result;
    }

    // retryable status codes
    if (shouldRetryOn(res.statusCode) === true && isIdempotent(o.method, o.idempotent) === true) {
      if ((attempt - 1) < this.maxRetries) {
        const ra = parseRetryAfter(res.headers['retry-after'], Date.now());
        const base = computeBackoff(this.baseDelayMs, attempt, this.maxDelayMs);
        const wait = Math.max(ra, base);
        this.hooks.run('onRetry', { status: res.statusCode, attempt: attempt, delayMs: wait });
        this.metrics.inc('http_retries_total', { reason: String(res.statusCode) }, 1);
        res.resume();
        await delay(wait);
        continue;
      }
    }

    // decode body if needed
    let bodyStream = res;
    if (isCompressed(res.headers) === true) {
      const dec = makeDecompressStream(res.headers);
      if (dec) {
        res.once('error', function () { try { dec.destroy(); } catch (_) {} });
        bodyStream = res.pipe(dec);
      }
    }

    // enforce body timeout
    const bodyTimeoutMs = this._applyDeadline(o.deadlineMs, this.bodyTimeout);
    let bodyTimeoutTimer = null;
    const self = this;
    let timedOut = false;
    if (bodyTimeoutMs > 0) {
      bodyTimeoutTimer = setTimeout(function () {
        timedOut = true;
        try { bodyStream.destroy(new TimeoutError('body', 'body timeout (' + String(bodyTimeoutMs) + ' ms)')); } catch (_) {}
      }, bodyTimeoutMs);
    }

    const cap = typeof o.maxResponseBytes === 'number' && o.maxResponseBytes > 0 ? o.maxResponseBytes : this.maxResponseBytes;
    const bodyBuf = await aggregateBodyWithCap(bodyStream, cap, o.signal, function (delta, total) {
      // bytes in metrics
      self.metrics.inc('http_bytes_in_total', {}, delta);
    }).catch(function (e) { return { __err: e }; });

    if (bodyTimeoutTimer) { clearTimeout(bodyTimeoutTimer); }

    if (bodyBuf && bodyBuf.__err) {
      lastErr = bodyBuf.__err;
      if (isIdempotent(o.method, o.idempotent) === false) break;
      if ((attempt - 1) >= this.maxRetries) break;
      const delayMs2 = computeBackoff(this.baseDelayMs, attempt, this.maxDelayMs);
      this.hooks.run('onRetry', { error: lastErr, attempt: attempt, delayMs: delayMs2 });
      this.metrics.inc('http_retries_total', { reason: String(lastErr.code || 'stream') }, 1);
      continue;
    }

    // store cache for GET 2xx
    if (o.method.toUpperCase() === 'GET' && res.statusCode >= 200 && res.statusCode < 300) {
      const ce = {
        etag: res.headers['etag'] || null,
        lastModified: res.headers['last-modified'] || null,
        body: bodyBuf,
        headers: res.headers,
        status: res.statusCode
      };
      this.cache.put('GET', o.url, ce);
      this.hooks.run('onCacheStore', { url: o.url, status: res.statusCode });
    }

    // metrics + circuit success
    this.metrics.inc('http_requests_total', { method: o.method.toUpperCase(), code: String(res.statusCode), proto: 'http/1.1' }, 1);
    circuit.onSuccess();

    const result = {
      status: res.statusCode,
      headers: res.headers,
      body: bodyBuf,
      stream: undefined,
      timings: { start: once.timings.start, headersAt: once.timings.headersAt, doneAt: performance.now() },
      attempts: attempt,
      fromCache: false
    };
    this.hooks.run('afterResponse', { url: o.url, status: result.status, attempts: attempt, fromCache: false });
    return result;
  }

  // if here, exhausted retries
  circuit.onFailure();
  if (lastRes && lastRes.statusCode) {
    this.metrics.inc('http_requests_total', { method: o.method.toUpperCase(), code: String(lastRes.statusCode), proto: 'http/1.1' }, 1);
  }
  throw new RetryExhaustedError(attempt, lastErr);
};

Client.prototype.close = function close() {
  try { this.httpAgent.destroy(); } catch (_) {}
  try { this.httpsAgent.destroy(); } catch (_) {}
};

export default Client;
export { Client };


