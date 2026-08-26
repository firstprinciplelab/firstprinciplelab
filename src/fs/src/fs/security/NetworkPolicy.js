'use strict';

import dns from 'node:dns/promises';
import net from 'node:net';
import { RNFSSecurityError, badRequest } from '../errors.js';

const DEFAULT_DENIED_HOSTS = Object.freeze([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata',
]);

function normalizeHost(value) {
  return String(value || '').trim().replace(/^\[|\]$/g, '').toLowerCase();
}

function hostMatches(pattern, host) {
  const expected = normalizeHost(pattern);
  const actual = normalizeHost(host);
  if (!expected) return false;
  if (expected === actual) return true;
  if (expected.startsWith('*.')) {
    const suffix = expected.slice(1);
    return actual.endsWith(suffix) && actual.length > suffix.length;
  }
  return false;
}

function ipv4Number(address) {
  const parts = String(address).split('.').map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return null;
  return (((parts[0] * 256 + parts[1]) * 256 + parts[2]) * 256 + parts[3]) >>> 0;
}

function ipv4In(address, base, prefix) {
  const value = ipv4Number(address);
  const start = ipv4Number(base);
  if (value == null || start == null) return false;
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  return (value & mask) === (start & mask);
}

function isPrivateIpv4(address) {
  return [
    ['0.0.0.0', 8],
    ['10.0.0.0', 8],
    ['100.64.0.0', 10],
    ['127.0.0.0', 8],
    ['169.254.0.0', 16],
    ['172.16.0.0', 12],
    ['192.0.0.0', 24],
    ['192.0.2.0', 24],
    ['192.88.99.0', 24],
    ['192.168.0.0', 16],
    ['198.18.0.0', 15],
    ['198.51.100.0', 24],
    ['203.0.113.0', 24],
    ['224.0.0.0', 4],
    ['240.0.0.0', 4],
  ].some(([base, prefix]) => ipv4In(address, base, prefix));
}

function normalizedIpv6(address) {
  return normalizeHost(address).split('%')[0];
}

function mappedIpv4(address) {
  const value = normalizedIpv6(address);
  const match = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(value);
  return match ? match[1] : null;
}

function isPrivateIpv6(address) {
  const value = normalizedIpv6(address);
  const mapped = mappedIpv4(value);
  if (mapped) return isPrivateIpv4(mapped);
  return value === '::' || value === '::1'
    || /^f[cd][0-9a-f]{2}:/i.test(value)
    || /^fe[89ab][0-9a-f]:/i.test(value)
    || /^2001:db8:/i.test(value)
    || /^ff/i.test(value);
}

export function isPrivateNetworkAddress(address) {
  const family = net.isIP(normalizeHost(address));
  if (family === 4) return isPrivateIpv4(address);
  if (family === 6) return isPrivateIpv6(address);
  return false;
}

export class NetworkPolicy {
  constructor(options = {}) {
    this.mode = String(options.mode || 'compat').toLowerCase();
    const allowHttp = options.allowHttp === undefined ? this.mode === 'compat' : options.allowHttp === true;
    this.allowedProtocols = new Set((options.allowedProtocols || (allowHttp ? ['http:', 'https:'] : ['https:']))
      .map((protocol) => String(protocol).toLowerCase().replace(/:$/, '') + ':'));
    this.allowPrivateNetworks = options.allowPrivateNetworks === undefined
      ? this.mode === 'compat'
      : options.allowPrivateNetworks === true;
    this.allowUrlCredentials = options.allowUrlCredentials === true;
    this.allowedHosts = (options.allowedHosts || []).map(normalizeHost).filter(Boolean);
    const defaultDenied = this.mode === 'compat' ? [] : DEFAULT_DENIED_HOSTS;
    this.deniedHosts = [...defaultDenied, ...(options.deniedHosts || [])].map(normalizeHost).filter(Boolean);
    this.lookup = typeof options.lookup === 'function' ? options.lookup : dns.lookup.bind(dns);
    this.maxAddresses = Math.max(1, Math.min(64, Number(options.maxAddresses) || 16));
  }

  async authorize(input) {
    let url;
    try { url = input instanceof URL ? new URL(input.href) : new URL(String(input)); }
    catch (error) { throw badRequest('Invalid remote storage URL.', { cause: error }); }

    if (!this.allowedProtocols.has(url.protocol.toLowerCase())) {
      throw new RNFSSecurityError(`Remote protocol '${url.protocol}' is not allowed.`, {
        code: 'RNFS_NETWORK_PROTOCOL_DENIED',
        details: { protocol: url.protocol },
      });
    }
    if ((url.username || url.password) && !this.allowUrlCredentials) {
      throw new RNFSSecurityError('Credentials embedded in remote storage URLs are not allowed.', {
        code: 'RNFS_NETWORK_URL_CREDENTIALS_DENIED',
      });
    }

    const host = normalizeHost(url.hostname);
    if (!host) throw badRequest('Remote storage URL requires a hostname.');
    if (this.allowedHosts.length && !this.allowedHosts.some((pattern) => hostMatches(pattern, host))) {
      throw new RNFSSecurityError(`Remote host '${host}' is not in the allowlist.`, {
        code: 'RNFS_NETWORK_HOST_NOT_ALLOWED',
        details: { host },
      });
    }
    if (this.deniedHosts.some((pattern) => hostMatches(pattern, host)) && !this.allowedHosts.some((pattern) => hostMatches(pattern, host))) {
      throw new RNFSSecurityError(`Remote host '${host}' is denied.`, {
        code: 'RNFS_NETWORK_HOST_DENIED',
        details: { host },
      });
    }

    const literalFamily = net.isIP(host);
    const addresses = literalFamily
      ? [{ address: host, family: literalFamily }]
      : await this.lookup(host, { all: true, verbatim: true });
    const normalized = (Array.isArray(addresses) ? addresses : [addresses])
      .filter((entry) => entry?.address)
      .slice(0, this.maxAddresses)
      .map((entry) => ({ address: normalizeHost(entry.address), family: Number(entry.family) || net.isIP(entry.address) }));
    if (!normalized.length) {
      throw new RNFSSecurityError(`Remote host '${host}' did not resolve to an address.`, {
        code: 'RNFS_NETWORK_DNS_EMPTY',
        retryable: true,
        details: { host },
      });
    }
    if (!this.allowPrivateNetworks) {
      const denied = normalized.find((entry) => isPrivateNetworkAddress(entry.address));
      if (denied) {
        throw new RNFSSecurityError(`Remote host '${host}' resolved to a private or reserved address.`, {
          code: 'RNFS_NETWORK_PRIVATE_ADDRESS_DENIED',
          details: { host, address: denied.address, family: denied.family },
        });
      }
    }

    const selected = normalized[0];
    return Object.freeze({
      url,
      host,
      address: selected.address,
      family: selected.family,
      addresses: Object.freeze(normalized),
      lookup: (_hostname, _options, callback) => callback(null, selected.address, selected.family),
    });
  }

  snapshot() {
    return Object.freeze({
      mode: this.mode,
      allowedProtocols: Object.freeze([...this.allowedProtocols]),
      allowPrivateNetworks: this.allowPrivateNetworks,
      allowUrlCredentials: this.allowUrlCredentials,
      allowedHosts: Object.freeze([...this.allowedHosts]),
      deniedHosts: Object.freeze([...this.deniedHosts]),
      maxAddresses: this.maxAddresses,
    });
  }
}

export default NetworkPolicy;
