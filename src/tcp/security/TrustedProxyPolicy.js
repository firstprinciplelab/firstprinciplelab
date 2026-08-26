'use strict';

import { isIP } from 'node:net';

function normalizeIp(value) {
  const input = String(value || '').trim();
  return input.startsWith('::ffff:') ? input.slice(7) : input;
}

function ipv4ToInt(address) {
  const parts = address.split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    const octet = Number(part);
    if (!Number.isInteger(octet) || octet < 0 || octet > 255) return null;
    value = ((value << 8) | octet) >>> 0;
  }
  return value >>> 0;
}

function expandIpv6(address) {
  const input = normalizeIp(address).toLowerCase();
  if (!input.includes(':')) return null;
  const [leftRaw, rightRaw = ''] = input.split('::');
  if (input.split('::').length > 2) return null;
  const parse = (segment) => segment ? segment.split(':').filter(Boolean) : [];
  const left = parse(leftRaw);
  const right = parse(rightRaw);
  const missing = 8 - left.length - right.length;
  if ((input.includes('::') && missing < 1) || (!input.includes('::') && missing !== 0)) return null;
  const groups = [...left, ...Array(Math.max(0, missing)).fill('0'), ...right];
  if (groups.length !== 8) return null;
  const output = [];
  for (const group of groups) {
    if (!/^[0-9a-f]{1,4}$/i.test(group)) return null;
    output.push(Number.parseInt(group, 16));
  }
  return output;
}

function ipv6Matches(address, network, prefix) {
  const a = expandIpv6(address);
  const n = expandIpv6(network);
  if (!a || !n) return false;
  let remaining = prefix;
  for (let index = 0; index < 8; index++) {
    if (remaining <= 0) return true;
    const bits = Math.min(16, remaining);
    const mask = bits === 16 ? 0xffff : (0xffff << (16 - bits)) & 0xffff;
    if ((a[index] & mask) !== (n[index] & mask)) return false;
    remaining -= bits;
  }
  return true;
}

function compileRule(rule) {
  const value = normalizeIp(rule);
  if (!value) return () => false;
  if (value === '*' || value === 'all') return () => true;
  if (value === 'loopback') {
    return (address) => {
      const ip = normalizeIp(address);
      return ip === '127.0.0.1' || ip === '::1';
    };
  }
  const slash = value.indexOf('/');
  if (slash === -1) return (address) => normalizeIp(address) === value;

  const network = value.slice(0, slash);
  const version = isIP(network);
  const prefix = Number(value.slice(slash + 1));
  if (version === 4 && Number.isInteger(prefix) && prefix >= 0 && prefix <= 32) {
    const base = ipv4ToInt(network);
    const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
    return (address) => {
      const candidate = ipv4ToInt(normalizeIp(address));
      return candidate !== null && ((candidate & mask) >>> 0) === ((base & mask) >>> 0);
    };
  }
  if (version === 6 && Number.isInteger(prefix) && prefix >= 0 && prefix <= 128) {
    return (address) => ipv6Matches(normalizeIp(address), network, prefix);
  }
  throw new TypeError(`Invalid trusted proxy rule: ${rule}`);
}

export class TrustedProxyPolicy {
  constructor(input = false) {
    this.input = input;
    if (typeof input === 'function') this._test = input;
    else if (input === true) this._test = () => true;
    else {
      const values = Array.isArray(input)
        ? input
        : String(input || '').split(',').map((entry) => entry.trim()).filter(Boolean);
      const rules = values.map(compileRule);
      this._test = (address, socket) => rules.some((rule) => rule(address, socket));
    }
  }

  allows(address, socket = null) {
    try { return this._test(normalizeIp(address), socket) === true; }
    catch { return false; }
  }

  snapshot() {
    return {
      enabled: this.input === true || typeof this.input === 'function' || (Array.isArray(this.input) ? this.input.length > 0 : String(this.input || '').length > 0),
      mode: typeof this.input === 'function' ? 'function' : (this.input === true ? 'all' : 'allowlist'),
    };
  }
}

export default TrustedProxyPolicy;
