'use strict';

const dns = require('node:dns/promises');
const https = require('node:https');
const net = require('node:net');
const tls = require('node:tls');
const path = require('node:path');
const { readFile } = require('node:fs/promises');
const { EventEmitter } = require('node:events');
const { performance } = require('node:perf_hooks');

const BUILTIN_DISPOSABLE = require('./disposable.json');
const DEFAULT_BLACKLIST_PATH = path.join(__dirname, 'disposable.json');

function deepMerge(base, override) {
  const out = { ...base };
  for (const [key, value] of Object.entries(override || {})) {
    if (value && typeof value === 'object' && !Array.isArray(value) && base[key] && typeof base[key] === 'object' && !Array.isArray(base[key])) out[key] = deepMerge(base[key], value);
    else out[key] = value;
  }
  return out;
}

function toASCII(domain) {
  try { return new URL(`http://${domain}`).hostname.toLowerCase(); }
  catch { return String(domain || '').toLowerCase(); }
}

function delay(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason || new Error('Aborted'));
    const timer = setTimeout(resolve, ms);
    timer.unref?.();
    if (signal) signal.addEventListener('abort', () => { clearTimeout(timer); reject(signal.reason || new Error('Aborted')); }, { once: true });
  });
}

function combineSignal(signal, timeoutMs) {
  const controller = new AbortController();
  const signals = (Array.isArray(signal) ? signal : [signal]).filter(Boolean);
  let timer = null;
  const listeners = [];

  const abortFrom = (source) => {
    if (!controller.signal.aborted) controller.abort(source?.reason || new Error('Aborted'));
  };

  for (const source of signals) {
    if (source.aborted) abortFrom(source);
    else {
      const listener = () => abortFrom(source);
      source.addEventListener?.('abort', listener, { once: true });
      listeners.push([source, listener]);
    }
  }

  if (timeoutMs > 0) {
    timer = setTimeout(() => {
      if (!controller.signal.aborted) controller.abort(new Error('Timeout'));
    }, timeoutMs);
    timer.unref?.();
  }

  return {
    signal: controller.signal,
    close() {
      if (timer) clearTimeout(timer);
      for (const [source, listener] of listeners) source.removeEventListener?.('abort', listener);
      listeners.length = 0;
    },
  };
}

function abortable(promise, signal) {
  if (!signal) return Promise.resolve(promise);
  if (signal.aborted) return Promise.reject(signal.reason || new Error('Aborted'));
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(signal.reason || new Error('Aborted'));
    signal.addEventListener('abort', onAbort, { once: true });
    Promise.resolve(promise).then(
      (value) => { signal.removeEventListener('abort', onAbort); resolve(value); },
      (error) => { signal.removeEventListener('abort', onAbort); reject(error); },
    );
  });
}

class TTLCache {
  constructor(ttlMs = 300_000, maxItems = 10_000) {
    this.ttlMs = ttlMs;
    this.maxItems = maxItems;
    this.store = new Map();
  }
  get(key) {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) { this.store.delete(key); return null; }
    this.store.delete(key);
    this.store.set(key, entry);
    return entry.value;
  }
  set(key, value, ttlMs = this.ttlMs) {
    this.store.delete(key);
    this.store.set(key, { value, expiresAt: Date.now() + ttlMs });
    while (this.store.size > this.maxItems) this.store.delete(this.store.keys().next().value);
  }
  clear() { this.store.clear(); }
  snapshot() { return { size: this.store.size, maxItems: this.maxItems, ttlMs: this.ttlMs }; }
}

class DisposableDomainRegistry {
  constructor(options = {}) {
    this.file = options.file || DEFAULT_BLACKLIST_PATH;
    this.domains = new Set((options.domains || BUILTIN_DISPOSABLE).map((domain) => String(domain).toLowerCase()));
    this.refreshIntervalMs = Number(options.refreshIntervalMs || 60 * 60 * 1000);
    this.timer = null;
    if (options.autoRefresh === true) this.start();
  }
  has(domain) { return this.domains.has(String(domain || '').toLowerCase()); }
  async refresh() {
    const list = JSON.parse(await readFile(this.file, 'utf8'));
    if (!Array.isArray(list)) throw new Error('Disposable-domain file must contain an array.');
    this.domains = new Set(list.map((domain) => String(domain).toLowerCase()));
    return this.domains.size;
  }
  start() {
    if (this.timer || this.refreshIntervalMs <= 0) return this;
    this.timer = setInterval(() => this.refresh().catch(() => {}), this.refreshIntervalMs);
    this.timer.unref?.();
    return this;
  }
  close() { if (this.timer) clearInterval(this.timer); this.timer = null; }
  snapshot() { return { size: this.domains.size, refreshing: Boolean(this.timer), file: this.file }; }
}

class ProbeQueue {
  constructor(options = {}) {
    this.concurrency = Math.max(1, Number(options.concurrency || 10));
    this.maxQueued = Math.max(1, Number(options.maxQueued || 1_000));
    this.active = 0;
    this.queue = [];
    this.closed = false;
    this.waiters = [];
  }
  run(fn) {
    if (this.closed) return Promise.reject(new Error('Probe queue is closed.'));
    if (this.queue.length >= this.maxQueued) return Promise.reject(Object.assign(new Error('Probe queue is full.'), { code: 'EMAIL_PROBE_QUEUE_FULL' }));
    return new Promise((resolve, reject) => {
      this.queue.push({ fn, resolve, reject });
      this._drain();
    });
  }
  _drain() {
    while (!this.closed && this.active < this.concurrency && this.queue.length) {
      const job = this.queue.shift();
      this.active++;
      Promise.resolve().then(job.fn).then(job.resolve, job.reject).finally(() => {
        this.active--;
        if (this.closed && this.active === 0) {
          for (const resolve of this.waiters.splice(0)) resolve();
        } else {
          this._drain();
        }
      });
    }
  }
  close() {
    if (!this.closed) {
      this.closed = true;
      for (const job of this.queue.splice(0)) job.reject(new Error('Probe queue closed.'));
    }
    if (this.active === 0) return Promise.resolve();
    return new Promise((resolve) => this.waiters.push(resolve));
  }
  snapshot() { return { active: this.active, queued: this.queue.length, concurrency: this.concurrency, maxQueued: this.maxQueued }; }
}

class HostCircuitBreaker {
  constructor(options = {}) {
    this.threshold = Math.max(1, Number(options.threshold || 5));
    this.blackoutMs = Math.max(1, Number(options.blackoutMs || 10 * 60_000));
    this.hosts = new Map();
  }
  isOpen(host) {
    const entry = this.hosts.get(host);
    if (!entry) return false;
    if (entry.openUntil > Date.now()) return true;
    this.hosts.delete(host);
    return false;
  }
  failure(host) {
    const entry = this.hosts.get(host) || { failures: 0, openUntil: 0 };
    entry.failures++;
    if (entry.failures >= this.threshold) { entry.failures = 0; entry.openUntil = Date.now() + this.blackoutMs; }
    this.hosts.set(host, entry);
  }
  success(host) { this.hosts.delete(host); }
  snapshot() { return { hosts: this.hosts.size, threshold: this.threshold, blackoutMs: this.blackoutMs }; }
}

class EmailDomainValidator extends EventEmitter {
  constructor(options = {}) {
    super();
    const profile = String(options.profile || 'legacy').toLowerCase();
    const defaults = {
      profile,
      mode: 'deliverability',
      deadlineMs: 15_000,
      dns: {
        cacheTtlSec: 300,
        cacheMaxItems: 10_000,
        useDnssec: true,
        trustedOnly: false,
        geoDistributed: true,
        resolvers: ['1.1.1.1', '8.8.8.8'],
        dohUrl: 'https://cloudflare-dns.com/dns-query',
        maxResponseBytes: 256 * 1024,
        timeoutMs: 3_000,
        txt: { timeoutMs: 3_000, maxRetries: 2, retryDelayMs: 500 },
      },
      smtp: {
        enabled: true,
        ports: [25, 587],
        timeoutMs: 7_000,
        heloName: 'rawnode.local',
        allowRcptProbe: false,
        useTlsProbe: false,
        tlsPort: 465,
        tlsTimeout: 7_000,
        rejectUnauthorized: profile === 'enterprise',
        maxGreylistRetries: 2,
        greylistBackoffMs: 1_000,
      },
      concurrency: { maxSockets: 10, maxQueued: 1_000, closeTimeoutMs: 2_000 },
      blacklist: { enabled: true, autoRefresh: false, refreshIntervalMs: 60 * 60 * 1000, file: DEFAULT_BLACKLIST_PATH },
      circuitBreaker: { threshold: 5, blackoutMs: 10 * 60_000 },
      privacy: { redactEvents: profile === 'enterprise' },
      network: { allowHost: null },
    };
    this.cfg = deepMerge(defaults, options);
    this.adapters = options.adapters || options.networkAdapters || Object.create(null);
    this.cache = new TTLCache(this.cfg.dns.cacheTtlSec * 1000, this.cfg.dns.cacheMaxItems);
    this.blacklist = options.disposableRegistry || new DisposableDomainRegistry(this.cfg.blacklist);
    this.queue = new ProbeQueue({ concurrency: this.cfg.concurrency.maxSockets, maxQueued: this.cfg.concurrency.maxQueued });
    this.circuit = new HostCircuitBreaker(this.cfg.circuitBreaker);
    this.sockets = new Set();
    this.lifecycle = new AbortController();
    this.closed = false;
    this.stats = {
      validations: 0, valid: 0, invalid: 0, unknown: 0, untrusted: 0,
      cacheHits: 0, dnsLookups: 0, smtpProbes: 0, tlsProbes: 0, errors: 0,
    };
    this.geoResolvers = (this.cfg.dns.resolvers || []).map((server) => {
      const resolver = new dns.Resolver();
      resolver.setServers([server]);
      return resolver;
    });
  }

  static isValidLocalPart(value) {
    const user = String(value || '');
    if (!user || Buffer.byteLength(user) > 64 || user.startsWith('.') || user.endsWith('.') || user.includes('..')) return false;
    const dotAtom = /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/;
    const quoted = /^"(?:[\x20\x21\x23-\x5B\x5D-\x7E]|\\[\x00-\x7F])*"$/;
    return dotAtom.test(user) || quoted.test(user);
  }

  static parse(email) {
    if (typeof email !== 'string' || Buffer.byteLength(email) > 254) return null;
    const at = email.lastIndexOf('@');
    if (at <= 0 || at === email.length - 1) return null;
    const user = email.slice(0, at);
    const domain = toASCII(email.slice(at + 1));
    if (!EmailDomainValidator.isValidLocalPart(user) || !domain || domain.length > 253 || !domain.includes('.') || domain.startsWith('.') || domain.endsWith('.')) return null;
    return { user, domain, address: `${user}@${domain}` };
  }

  _eventEmail(email) {
    if (!this.cfg.privacy.redactEvents) return email;
    const parsed = EmailDomainValidator.parse(email);
    return parsed ? `***@${parsed.domain}` : '[redacted]';
  }

  _emit(name, payload) {
    try { this.emit(name, payload); } catch {}
  }

  _allowedHost(host) {
    const policy = this.cfg.network.allowHost;
    return typeof policy !== 'function' || policy(host) !== false;
  }

  async dnssecResolveMx(domain, options = {}) {
    if (typeof this.adapters.dnssecResolveMx === 'function') {
      return this.adapters.dnssecResolveMx(toASCII(domain), options);
    }
    const query = new URL(this.cfg.dns.dohUrl);
    query.searchParams.set('ct', 'application/dns-json');
    query.searchParams.set('name', toASCII(domain));
    query.searchParams.set('type', 'MX');
    const scoped = combineSignal(options.signal, options.timeoutMs || this.cfg.dns.timeoutMs);
    try {
      const json = await new Promise((resolve, reject) => {
        const request = https.get(query, { headers: { Accept: 'application/dns-json' }, signal: scoped.signal }, (response) => {
          if (response.statusCode < 200 || response.statusCode >= 300) { response.resume(); reject(new Error(`DoH status ${response.statusCode}`)); return; }
          const chunks = [];
          let bytes = 0;
          response.on('data', (chunk) => {
            bytes += chunk.length;
            if (bytes > this.cfg.dns.maxResponseBytes) { request.destroy(new Error('DoH response too large.')); return; }
            chunks.push(chunk);
          });
          response.on('end', () => {
            try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
            catch (error) { reject(error); }
          });
          response.on('error', reject);
        });
        request.on('error', reject);
      });
      const records = (json.Answer || []).filter((record) => record.type === 15).map((record) => {
        const match = /^\s*(\d+)\s+(.+?)\.?\s*$/.exec(record.data || '');
        return match ? { priority: Number(match[1]), exchange: match[2].toLowerCase() } : null;
      }).filter(Boolean).sort((a, b) => a.priority - b.priority);
      Object.defineProperty(records, 'trusted', { value: Boolean(json.AD), enumerable: true, configurable: true });
      if (!records.length) throw new Error('NoMX');
      return records;
    } finally { scoped.close(); }
  }

  async geoResolveMx(domain, options = {}) {
    if (typeof this.adapters.geoResolveMx === 'function') {
      return this.adapters.geoResolveMx(toASCII(domain), options);
    }
    if (!this.geoResolvers.length) throw new Error('No geo resolvers configured.');
    const records = await abortable(Promise.any(this.geoResolvers.map((resolver) => resolver.resolveMx(toASCII(domain)))), options.signal);
    return records.map((record) => {
      const raw = String(record.exchange || '').trim();
      return { exchange: raw === '.' ? '.' : raw.replace(/\.$/, '').toLowerCase(), priority: record.priority };
    }).filter((record) => record.exchange).sort((a, b) => a.priority - b.priority);
  }

  async resolveMx(domain, options = {}) {
    const name = toASCII(domain);
    const key = `mx:${name}`;
    const cached = this.cache.get(key);
    if (cached) { this.stats.cacheHits++; return cached; }
    this.stats.dnsLookups++;
    if (typeof this.adapters.resolveMx === 'function') {
      const custom = await abortable(this.adapters.resolveMx(name, options), options.signal);
      if ((custom || []).some((record) => String(record.exchange || record.host || '').trim() === '.')) {
        throw Object.assign(new Error('Domain explicitly accepts no email.'), { code: 'NULL_MX' });
      }
      const records = (custom || []).map((record) => ({
        exchange: String(record.exchange || record.host || '').replace(/\.$/, '').toLowerCase(),
        priority: Number(record.priority || 0),
        ...(record.addressFallback ? { addressFallback: true } : {}),
      })).filter((record) => record.exchange).sort((a, b) => a.priority - b.priority);
      Object.defineProperties(records, {
        trusted: { value: Boolean(custom?.trusted), enumerable: true, configurable: true },
        checks: { value: ['adapter'], enumerable: false, configurable: true },
      });
      if (!records.length) throw Object.assign(new Error('No mail route.'), { code: 'NO_MX' });
      this.cache.set(key, records);
      return records;
    }
    let records = null;
    let trusted = false;
    const checks = [];

    if (this.cfg.dns.useDnssec) {
      try { records = await this.dnssecResolveMx(name, options); trusted = Boolean(records.trusted); checks.push('dnssec'); }
      catch (error) { checks.push(`dnssec:${error.message}`); }
    }
    if (!records && this.cfg.dns.geoDistributed) {
      try { records = await this.geoResolveMx(name, options); checks.push('geo'); }
      catch (error) { checks.push(`geo:${error.message}`); }
    }
    if (!records || records.length === 0) {
      let mxError = null;
      try {
        const mxOperation = typeof this.adapters.resolveClassicMx === 'function'
          ? this.adapters.resolveClassicMx(name, options)
          : dns.resolveMx(name);
        const mxRecords = await abortable(mxOperation, options.signal);
        if (mxRecords.some((record) => String(record.exchange || '').trim() === '.')) {
          throw Object.assign(new Error('Domain explicitly accepts no email.'), { code: 'NULL_MX' });
        }
        records = mxRecords
          .map((record) => ({ exchange: String(record.exchange).replace(/\.$/, '').toLowerCase(), priority: record.priority }))
          .filter((record) => record.exchange)
          .sort((a, b) => a.priority - b.priority);
        checks.push('classic-mx');
      } catch (error) {
        if (error?.code === 'NULL_MX') throw error;
        mxError = error;
        records = null;
      }

      // RFC mail routing permits address-record fallback when a domain has no
      // MX records. An explicit null MX (exchange ".") is handled above and
      // must never fall back to A/AAAA.
      if (!records || records.length === 0) {
        let addresses;
        if (typeof this.adapters.resolveAddress === 'function') {
          addresses = await abortable(this.adapters.resolveAddress(name, options), options.signal);
        } else {
          const [ipv4, ipv6] = await Promise.allSettled([
            abortable(dns.resolve4(name), options.signal),
            abortable(dns.resolve6(name), options.signal),
          ]);
          addresses = [
            ...(ipv4.status === 'fulfilled' ? ipv4.value : []),
            ...(ipv6.status === 'fulfilled' ? ipv6.value : []),
          ];
        }
        records = Array.from(new Set(addresses || [])).map((exchange) => ({ exchange, priority: 0, addressFallback: true }));
        checks.push(`address-fallback:${mxError?.code || mxError?.message || 'empty-mx'}`);
      }
    }
    if (records.some((record) => record.exchange === '.')) {
      throw Object.assign(new Error('Domain explicitly accepts no email.'), { code: 'NULL_MX' });
    }
    Object.defineProperties(records, {
      trusted: { value: trusted, enumerable: true, configurable: true },
      checks: { value: checks, enumerable: false, configurable: true },
    });
    if (!records.length) throw Object.assign(new Error('No mail route.'), { code: 'NO_MX' });
    this.cache.set(key, records);
    this._emit('mxLookup', { domain: name, records, trusted });
    return records;
  }

  async _resolveTxtWithRetry(name, options = {}) {
    const cfg = this.cfg.dns.txt;
    let lastError;
    for (let attempt = 0; attempt <= cfg.maxRetries; attempt++) {
      const scoped = combineSignal(options.signal, cfg.timeoutMs);
      try {
        const operation = typeof this.adapters.resolveTxt === 'function'
          ? this.adapters.resolveTxt(name, { ...options, signal: scoped.signal })
          : dns.resolveTxt(name);
        return await abortable(operation, scoped.signal);
      }
      catch (error) {
        lastError = error;
        if (attempt < cfg.maxRetries) await delay(cfg.retryDelayMs, options.signal);
      } finally { scoped.close(); }
    }
    throw lastError;
  }

  async hasValidSpf(domain, options = {}) {
    let valid = false;
    try {
      const records = await this._resolveTxtWithRetry(domain, options);
      valid = records.filter((record) => record.join('').trim().toLowerCase().startsWith('v=spf1')).length === 1;
    } catch {}
    this._emit('spfCheck', { domain, valid });
    return valid;
  }

  async hasDmarc(domain, options = {}) {
    let valid = false;
    try {
      const records = await this._resolveTxtWithRetry(`_dmarc.${domain}`, options);
      valid = records.filter((record) => record.join('').trim().toUpperCase().startsWith('V=DMARC1')).length === 1;
    } catch {}
    this._emit('dmarcCheck', { domain, valid });
    return valid;
  }

  enqueue(fn) { return this.queue.run(fn); }
  _isTripped(host) { return this.circuit.isOpen(host); }
  _recordFailure(host) { this.circuit.failure(host); }
  _recordSuccess(host) { this.circuit.success(host); }

  async probeSmtp(exchange, user, options = {}) {
    if (!this.cfg.smtp.enabled || !this._allowedHost(exchange)) return false;
    if (this._isTripped(exchange)) { this._emit('smtpProbe', { host: exchange, success: false, bypassed: true }); return false; }
    this.stats.smtpProbes++;
    return this.enqueue(async () => {
      if (typeof this.adapters.probeSmtp === 'function') {
        return Boolean(await this.adapters.probeSmtp(exchange, user, options));
      }
      return this._smtpConversation(exchange, user, options);
    });
  }

  _smtpConversation(exchange, user, options = {}) {
    return new Promise((resolve) => {
      const port = Number(options.port || this.cfg.smtp.ports[0]);
      const socket = net.createConnection({ host: exchange, port });
      this.sockets.add(socket);
      socket.setTimeout(options.timeoutMs || this.cfg.smtp.timeoutMs);
      let buffer = '';
      let stage = 'greeting';
      let greyRetries = 0;
      let settled = false;
      const timers = new Set();
      let abortListener = null;

      const finish = (success, reason) => {
        if (settled) return;
        settled = true;
        for (const timer of timers) clearTimeout(timer);
        timers.clear();
        if (options.signal && abortListener) options.signal.removeEventListener('abort', abortListener);
        try { socket.write('QUIT\r\n'); } catch {}
        socket.removeAllListeners();
        socket.destroy();
        this.sockets.delete(socket);
        if (success) this._recordSuccess(exchange); else this._recordFailure(exchange);
        this._emit('smtpProbe', { host: exchange, success, reason });
        resolve(success);
      };
      const send = (line) => { if (!settled && socket.writable) socket.write(`${line}\r\n`); };
      const onResponse = (code) => {
        if (stage === 'greeting') {
          if (code !== 220) return finish(false, `greeting:${code}`);
          stage = 'ehlo';
          return send(`EHLO ${this.cfg.smtp.heloName}`);
        }
        if (stage === 'ehlo') {
          if (code < 200 || code >= 400) return finish(false, `ehlo:${code}`);
          if (!this.cfg.smtp.allowRcptProbe || !user) return finish(true, 'ehlo');
          stage = 'mail';
          return send('MAIL FROM:<>');
        }
        if (stage === 'mail') {
          if (code < 200 || code >= 400) return finish(false, `mail:${code}`);
          stage = 'rcpt';
          return send(`RCPT TO:<${options.recipient || `${user}@${options.domain || exchange}`}>`);
        }
        if (stage === 'rcpt') {
          if (code === 250 || code === 251 || code === 252) return finish(true, `rcpt:${code}`);
          if (code >= 400 && code < 500 && greyRetries < this.cfg.smtp.maxGreylistRetries) {
            greyRetries++;
            const timer = setTimeout(() => {
              timers.delete(timer);
              send(`RCPT TO:<${options.recipient || `${user}@${options.domain || exchange}`}>`);
            }, this.cfg.smtp.greylistBackoffMs);
            timers.add(timer);
            timer.unref?.();
            return;
          }
          return finish(false, `rcpt:${code}`);
        }
      };

      socket.on('data', (chunk) => {
        buffer += chunk.toString('utf8');
        let newline;
        while ((newline = buffer.indexOf('\r\n')) !== -1) {
          const line = buffer.slice(0, newline);
          buffer = buffer.slice(newline + 2);
          const match = /^(\d{3})([ -])/.exec(line);
          if (!match || match[2] === '-') continue;
          onResponse(Number(match[1]));
        }
      });
      socket.on('timeout', () => finish(false, 'timeout'));
      socket.on('error', (error) => finish(false, error.code || error.message));
      socket.on('close', () => finish(false, 'closed'));
      if (options.signal) {
        abortListener = () => finish(false, 'aborted');
        if (options.signal.aborted) abortListener();
        else options.signal.addEventListener('abort', abortListener, { once: true });
      }
    });
  }

  async probeTls(exchange, options = {}) {
    if (!this._allowedHost(exchange)) return false;
    if (this._isTripped(exchange)) { this._emit('tlsProbe', { host: exchange, success: false, bypassed: true }); return false; }
    this.stats.tlsProbes++;
    return this.enqueue(async () => {
      if (typeof this.adapters.probeTls === 'function') {
        return Boolean(await this.adapters.probeTls(exchange, options));
      }
      return new Promise((resolve) => {
        let settled = false;
        let abortListener = null;
        const socket = tls.connect({
        host: exchange,
        port: options.port || this.cfg.smtp.tlsPort,
        servername: exchange,
        rejectUnauthorized: options.rejectUnauthorized ?? this.cfg.smtp.rejectUnauthorized,
      });
        this.sockets.add(socket);
        socket.setTimeout(options.timeoutMs || this.cfg.smtp.tlsTimeout);
        const finish = (success, reason) => {
        if (settled) return;
        settled = true;
        if (options.signal && abortListener) options.signal.removeEventListener('abort', abortListener);
        socket.removeAllListeners();
        socket.destroy();
        this.sockets.delete(socket);
        if (success) this._recordSuccess(exchange); else this._recordFailure(exchange);
        this._emit('tlsProbe', { host: exchange, success, reason });
        resolve(success);
      };
      socket.on('secureConnect', () => finish(true, 'secure'));
      socket.on('timeout', () => finish(false, 'timeout'));
      socket.on('error', (error) => finish(false, error.code || error.message));
      socket.on('close', () => finish(false, 'closed'));
      if (options.signal) {
        abortListener = () => finish(false, 'aborted');
        if (options.signal.aborted) abortListener();
        else options.signal.addEventListener('abort', abortListener, { once: true });
      }
      });
    });
  }

  async validate(email, options = {}) {
    if (this.closed) throw new Error('EmailDomainValidator is closed.');
    const startedAt = performance.now();
    this.stats.validations++;
    this._emit('validateStart', { email: this._eventEmail(email) });
    const scoped = combineSignal([options.signal, this.lifecycle.signal], options.deadlineMs || this.cfg.deadlineMs);
    const checks = { syntax: false, disposable: false, spf: false, dmarc: false, mx: false, dnssec: false, smtp: false, tls: false };
    const warnings = [];
    const tier = String(options.tier || options.mode || this.cfg.mode || 'deliverability').toLowerCase();
    if (!['syntax', 'policy', 'domain', 'deliverability'].includes(tier)) {
      scoped.close();
      throw new TypeError(`Unknown email validation tier [${tier}].`);
    }

    const finish = (status, reasonCode, extra = {}) => {
      this.stats[status] = (this.stats[status] || 0) + 1;
      const result = {
        status,
        spf: checks.spf,
        dmarc: checks.dmarc,
        confidence: extra.confidence || (status === 'valid' ? 'medium' : status === 'invalid' ? 'high' : 'low'),
        reasonCode,
        checks,
        durationMs: performance.now() - startedAt,
        domain: extra.domain || null,
        mx: extra.mx || [],
        warnings,
      };
      this._emit('validateEnd', { email: this._eventEmail(email), result: status, reasonCode, spf: checks.spf, dmarc: checks.dmarc, durationMs: result.durationMs });
      scoped.close();
      return result;
    };

    try {
      const parsed = EmailDomainValidator.parse(email);
      if (!parsed) return finish('invalid', 'INVALID_SYNTAX');
      checks.syntax = true;
      if (tier === 'syntax') return finish('valid', 'SYNTAX_VALID', { domain: parsed.domain, confidence: 'high' });
      if (this.cfg.blacklist.enabled && this.blacklist.has(parsed.domain)) {
        checks.disposable = true;
        return finish('invalid', 'DISPOSABLE_DOMAIN', { domain: parsed.domain });
      }
      if (tier === 'policy') return finish('valid', 'POLICY_ACCEPTED', { domain: parsed.domain, confidence: 'medium' });

      const [spf, dmarc, mxResult] = await Promise.all([
        this.hasValidSpf(parsed.domain, { signal: scoped.signal }),
        this.hasDmarc(parsed.domain, { signal: scoped.signal }),
        this.resolveMx(parsed.domain, { signal: scoped.signal }).then((records) => ({ records }), (error) => ({ error })),
      ]);
      checks.spf = spf;
      checks.dmarc = dmarc;
      if (mxResult.error) return finish('invalid', mxResult.error.code === 'NULL_MX' ? 'NULL_MX' : 'NO_MAIL_ROUTE', { domain: parsed.domain });
      const mx = mxResult.records;
      checks.mx = true;
      checks.dnssec = Boolean(mx.trusted);
      if (this.cfg.dns.trustedOnly && !mx.trusted) return finish('untrusted', 'DNSSEC_REQUIRED', { domain: parsed.domain, mx });

      if (tier === 'domain' || options.probe === false || this.cfg.smtp.enabled === false) {
        return finish('valid', 'MAIL_ROUTE_FOUND', { domain: parsed.domain, mx, confidence: mx.trusted ? 'high' : 'medium' });
      }
      if (this.cfg.smtp.useTlsProbe) {
        for (const record of mx) {
          if (await this.probeTls(record.exchange, { signal: scoped.signal })) {
            checks.tls = true;
            return finish('valid', 'TLS_MAIL_SERVICE_REACHABLE', { domain: parsed.domain, mx, confidence: 'medium' });
          }
          if (scoped.signal.aborted) throw scoped.signal.reason || new Error('Aborted');
        }
      }
      for (const record of mx) {
        if (await this.probeSmtp(record.exchange, parsed.user, { signal: scoped.signal, recipient: parsed.address, domain: parsed.domain })) {
          checks.smtp = true;
          if (!this.cfg.smtp.allowRcptProbe) warnings.push('SMTP greeting confirms a reachable mail service, not the existence of the individual mailbox.');
          return finish('valid', this.cfg.smtp.allowRcptProbe ? 'SMTP_RECIPIENT_ACCEPTED' : 'SMTP_SERVICE_REACHABLE', { domain: parsed.domain, mx, confidence: this.cfg.smtp.allowRcptProbe ? 'high' : 'medium' });
        }
        if (scoped.signal.aborted) throw scoped.signal.reason || new Error('Aborted');
      }
      return finish('unknown', 'MAIL_SERVICE_UNREACHABLE', { domain: parsed.domain, mx, confidence: 'low' });
    } catch (error) {
      this.stats.errors++;
      if (scoped.signal.aborted) return finish('unknown', 'VALIDATION_ABORTED', { confidence: 'low' });
      warnings.push(error.message || String(error));
      return finish('unknown', 'VALIDATION_ERROR', { confidence: 'low' });
    }
  }

  health() {
    return {
      ok: !this.closed,
      closed: this.closed,
      cache: this.cache.snapshot(),
      blacklist: this.blacklist.snapshot(),
      queue: this.queue.snapshot(),
      circuitBreaker: this.circuit.snapshot(),
      sockets: this.sockets.size,
      stats: { ...this.stats },
    };
  }

  async close() {
    if (this.closed) return;
    this.closed = true;
    this.blacklist.close();
    const drained = this.queue.close();
    if (!this.lifecycle.signal.aborted) this.lifecycle.abort(new Error('EmailDomainValidator closed.'));
    for (const socket of this.sockets) socket.destroy();
    this.sockets.clear();
    const closeTimeoutMs = Math.max(1, Number(this.cfg.concurrency.closeTimeoutMs || 2_000));
    await Promise.race([drained, delay(closeTimeoutMs)]);
    this.cache.clear();
    this.removeAllListeners();
  }
}

module.exports = EmailDomainValidator;
module.exports.EmailDomainValidator = EmailDomainValidator;
module.exports.DisposableDomainRegistry = DisposableDomainRegistry;
module.exports.TTLCache = TTLCache;
module.exports.ProbeQueue = ProbeQueue;
module.exports.HostCircuitBreaker = HostCircuitBreaker;


