'use strict';

import { lookup as dnsLookup } from 'node:dns/promises';
import net from 'node:net';
import { HttpAbortError, HttpSecurityError } from '../errors/index.js';

const DEFAULT_PORT = Object.freeze({ 'http:': 80, 'https:': 443 });

export class OutboundSecurityPolicy {
  constructor(options = {}) {
    this.options = {
      allowedProtocols: new Set((options.allowedProtocols || ['http:', 'https:']).map((value) => String(value).toLowerCase())),
      allowedHosts: compilePatterns(options.allowedHosts || []),
      deniedHosts: compilePatterns(options.deniedHosts || []),
      allowedPorts: new Set((options.allowedPorts || []).map(Number).filter(Number.isInteger)),
      deniedPorts: new Set((options.deniedPorts || []).map(Number).filter(Number.isInteger)),
      allowPrivateNetworks: options.allowPrivateNetworks === true,
      allowLoopback: options.allowLoopback === true,
      allowLinkLocal: options.allowLinkLocal === true,
      allowCredentialsInUrl: options.allowCredentialsInUrl === true,
      validateDns: options.validateDns !== false,
      pinResolvedAddress: options.pinResolvedAddress !== false,
      blockDnsRebinding: options.blockDnsRebinding !== false,
      maxUrlBytes: Math.max(128, Number(options.maxUrlBytes) || 16 * 1024),
      maxQueryParameters: Math.max(1, Number(options.maxQueryParameters) || 2_048),
    };
  }

  async validate(input, options = {}) {
    const url = input instanceof URL ? new URL(input.href) : new URL(String(input));
    if (Buffer.byteLength(url.href) > this.options.maxUrlBytes) {
      throw new HttpSecurityError(`URL exceeds ${this.options.maxUrlBytes} bytes.`, { code: 'HTTP_URL_TOO_LONG' });
    }
    if (!this.options.allowedProtocols.has(url.protocol.toLowerCase())) {
      throw new HttpSecurityError(`Protocol '${url.protocol}' is not allowed.`, { code: 'HTTP_PROTOCOL_FORBIDDEN', details: { protocol: url.protocol } });
    }
    if (!this.options.allowCredentialsInUrl && (url.username || url.password)) {
      throw new HttpSecurityError('Credentials embedded in URLs are forbidden.', { code: 'HTTP_URL_CREDENTIALS_FORBIDDEN' });
    }
    const hostname = normalizeHostname(url.hostname);
    if (!hostname) throw new HttpSecurityError('HTTP URL hostname is required.', { code: 'HTTP_HOST_REQUIRED' });
    if (matches(this.options.deniedHosts, hostname)) throw new HttpSecurityError(`Outbound host '${hostname}' is denied.`, { code: 'HTTP_HOST_DENIED', details: { hostname } });
    if (this.options.allowedHosts.length && !matches(this.options.allowedHosts, hostname)) {
      throw new HttpSecurityError(`Outbound host '${hostname}' is not allowlisted.`, { code: 'HTTP_HOST_NOT_ALLOWED', details: { hostname } });
    }
    const port = url.port ? Number(url.port) : DEFAULT_PORT[url.protocol];
    if (!Number.isInteger(port) || port < 1 || port > 65_535) throw new HttpSecurityError('Invalid outbound port.', { code: 'HTTP_PORT_INVALID', details: { port } });
    if (this.options.deniedPorts.has(port)) throw new HttpSecurityError(`Outbound port ${port} is denied.`, { code: 'HTTP_PORT_DENIED', details: { port } });
    if (this.options.allowedPorts.size && !this.options.allowedPorts.has(port)) throw new HttpSecurityError(`Outbound port ${port} is not allowlisted.`, { code: 'HTTP_PORT_NOT_ALLOWED', details: { port } });

    let addresses = [];
    if (net.isIP(hostname)) addresses = [{ address: hostname, family: net.isIP(hostname) }];
    else if (this.options.validateDns && options.skipDns !== true) addresses = await lookupAll(hostname, options.signal);

    const classified = addresses.map((entry) => ({ ...entry, classification: classifyAddress(entry.address) }));
    const unsafe = classified.filter((entry) => !this._allowedClassification(entry.classification));
    if (unsafe.length && (this.options.blockDnsRebinding || unsafe.length === classified.length)) {
      throw new HttpSecurityError(`Outbound address for '${hostname}' is not permitted.`, {
        code: 'HTTP_ADDRESS_FORBIDDEN',
        details: { hostname, addresses: unsafe.map(({ address, family, classification }) => ({ address, family, classification })) },
      });
    }
    const permitted = classified.filter((entry) => this._allowedClassification(entry.classification));
    if (addresses.length && !permitted.length) throw new HttpSecurityError(`No permitted address resolved for '${hostname}'.`, { code: 'HTTP_DNS_NO_PERMITTED_ADDRESS' });

    const selected = permitted[0] || classified[0] || null;
    return {
      url,
      hostname,
      port,
      addresses: permitted,
      selected,
      lookup: this.options.pinResolvedAddress && selected ? pinnedLookup(permitted) : undefined,
    };
  }

  _allowedClassification(classification) {
    if (classification === 'public') return true;
    if (classification === 'loopback') return this.options.allowLoopback || this.options.allowPrivateNetworks;
    if (classification === 'link-local') return this.options.allowLinkLocal || this.options.allowPrivateNetworks;
    if (classification === 'private') return this.options.allowPrivateNetworks;
    return false;
  }

  snapshot() {
    return {
      ...this.options,
      allowedProtocols: [...this.options.allowedProtocols],
      allowedHosts: this.options.allowedHosts.map((pattern) => pattern.source),
      deniedHosts: this.options.deniedHosts.map((pattern) => pattern.source),
      allowedPorts: [...this.options.allowedPorts],
      deniedPorts: [...this.options.deniedPorts],
    };
  }
}

async function lookupAll(hostname, signal) {
  if (signal?.aborted) throw signal.reason instanceof Error ? signal.reason : new HttpAbortError();
  let abort;
  const aborted = new Promise((_, reject) => {
    abort = () => reject(signal?.reason instanceof Error ? signal.reason : new HttpAbortError());
    signal?.addEventListener?.('abort', abort, { once: true });
  });
  try {
    const operation = dnsLookup(hostname, { all: true, verbatim: true });
    const result = signal ? await Promise.race([operation, aborted]) : await operation;
    return result || [];
  } catch (error) {
    if (error instanceof HttpAbortError || error?.code === 'ABORT_ERR') throw error;
    throw new HttpSecurityError(`DNS resolution failed for '${hostname}'.`, { code: 'HTTP_DNS_RESOLUTION_FAILED', cause: error, retryable: true, details: { hostname } });
  } finally {
    signal?.removeEventListener?.('abort', abort);
  }
}

function pinnedLookup(addresses) {
  const list = addresses.map(({ address, family }) => ({ address, family }));
  let cursor = 0;
  return (_hostname, options, callback) => {
    const opts = typeof options === 'object' ? options : {};
    const matching = opts.family ? list.filter((entry) => entry.family === opts.family) : list;
    const candidates = matching.length ? matching : list;
    if (!candidates.length) return callback(Object.assign(new Error('No validated address is available.'), { code: 'ENOTFOUND' }));
    if (opts.all) return callback(null, candidates.map((entry) => ({ ...entry })));
    const selected = candidates[cursor++ % candidates.length];
    callback(null, selected.address, selected.family);
  };
}

export function classifyAddress(address) {
  const value = String(address || '').toLowerCase().replace(/^\[|\]$/g, '');
  const family = net.isIP(value);
  if (family === 4) return classifyIPv4(value);
  if (family === 6) return classifyIPv6(value);
  return 'invalid';
}

function classifyIPv4(value) {
  const octets = value.split('.').map(Number);
  if (octets.length !== 4 || octets.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return 'invalid';
  const [a, b] = octets;
  if (a === 0) return 'unspecified';
  if (a === 127) return 'loopback';
  if (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) return 'private';
  if (a === 169 && b === 254) return 'link-local';
  if (a >= 224 && a <= 239) return 'multicast';
  if (a >= 240) return 'reserved';
  if ((a === 100 && b >= 64 && b <= 127) || (a === 198 && (b === 18 || b === 19))) return 'private';
  if ((a === 192 && b === 0) || (a === 192 && b === 0 && octets[2] === 2) || (a === 198 && b === 51) || (a === 203 && b === 0)) return 'reserved';
  return 'public';
}

function classifyIPv6(value) {
  if (value === '::' || value === '0:0:0:0:0:0:0:0') return 'unspecified';
  if (value === '::1' || value === '0:0:0:0:0:0:0:1') return 'loopback';
  const mapped = value.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return classifyIPv4(mapped[1]);
  const first = parseInt(value.split(':')[0] || '0', 16);
  if ((first & 0xfe00) === 0xfc00) return 'private';
  if ((first & 0xffc0) === 0xfe80) return 'link-local';
  if ((first & 0xff00) === 0xff00) return 'multicast';
  if (value.startsWith('2001:db8:')) return 'reserved';
  return 'public';
}

function compilePatterns(values) {
  return values.map((value) => String(value).trim().toLowerCase()).filter(Boolean).map((source) => {
    if (source === '*') return { source, test: () => true };
    if (source.startsWith('*.')) {
      const suffix = source.slice(1);
      return { source, test: (host) => host.endsWith(suffix) && host.length > suffix.length };
    }
    return { source, test: (host) => host === source };
  });
}
function matches(patterns, hostname) { return patterns.some((pattern) => pattern.test(hostname)); }
function normalizeHostname(hostname) { return String(hostname || '').trim().toLowerCase().replace(/\.$/, '').replace(/^\[|\]$/g, ''); }

export default OutboundSecurityPolicy;
