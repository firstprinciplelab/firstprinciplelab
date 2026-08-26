'use strict';

import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { ConfigSecurityError } from '../errors/ConfigError.js';

function privateAddress(address) {
  const value = String(address || '').replace(/^::ffff:/, '');
  if (value === '::1' || value === '0:0:0:0:0:0:0:1') return true;
  if (isIP(value) === 4) {
    const [a, b] = value.split('.').map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a >= 224);
  }
  if (isIP(value) === 6) return /^f[cd]/i.test(value) || /^fe[89ab]/i.test(value) || value === '::';
  return false;
}

function hostAllowed(host, patterns) {
  if (!patterns?.length) return false;
  return patterns.some((pattern) => pattern === '*' || host === pattern || (pattern.startsWith('*.') && host.endsWith(pattern.slice(1))));
}

export class RemoteSourcePolicy {
  constructor(options = {}) {
    this.allowedProtocols = new Set(options.allowedProtocols || ['https:']);
    this.allowedHosts = options.allowedHosts || [];
    this.deniedHosts = new Set(options.deniedHosts || []);
    this.allowPrivate = options.allowPrivate === true;
    this.allowLoopback = options.allowLoopback === true;
    this.resolveDns = options.resolveDns !== false;
    this.maxBytes = Math.max(1, Number(options.maxBytes || 8 * 1024 * 1024));
    this.timeoutMs = Math.max(1, Number(options.timeoutMs || 10_000));
  }

  async check(input) {
    let url;
    try { url = input instanceof URL ? input : new URL(input); }
    catch { return { ok: false, code: 'CONFIG_REMOTE_URL_INVALID', message: 'Remote source URL is invalid' }; }
    if (!this.allowedProtocols.has(url.protocol)) return { ok: false, code: 'CONFIG_REMOTE_PROTOCOL_DENIED', message: `Remote protocol is not allowed: ${url.protocol}` };
    if (this.deniedHosts.has(url.hostname)) return { ok: false, code: 'CONFIG_REMOTE_HOST_DENIED', message: `Remote host is denied: ${url.hostname}` };
    if (this.allowedHosts.length && !hostAllowed(url.hostname, this.allowedHosts)) return { ok: false, code: 'CONFIG_REMOTE_HOST_NOT_ALLOWED', message: `Remote host is not allowlisted: ${url.hostname}` };
    const literal = isIP(url.hostname) ? [{ address: url.hostname }] : [];
    const addresses = literal.length || !this.resolveDns ? literal : await lookup(url.hostname, { all: true, verbatim: true }).catch(() => []);
    for (const entry of addresses) {
      if (privateAddress(entry.address) && !this.allowPrivate) {
        const loopback = String(entry.address).includes('127.') || entry.address === '::1';
        if (!(loopback && this.allowLoopback)) return { ok: false, code: 'CONFIG_REMOTE_PRIVATE_ADDRESS', message: 'Remote source resolves to a private or reserved address' };
      }
    }
    return { ok: true, url };
  }

  async assert(input) {
    const result = await this.check(input);
    if (!result.ok) throw new ConfigSecurityError(result.message, { code: result.code, stage: 'remote' });
    return result.url;
  }
}

export default RemoteSourcePolicy;
