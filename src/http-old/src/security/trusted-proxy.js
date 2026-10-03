'use strict';

import net from 'node:net';

function normalize(value) {
  const text = String(value || '').trim();
  return text.startsWith('::ffff:') ? text.slice(7) : text;
}

function ipv4Number(value) {
  const parts = normalize(value).split('.');
  if (parts.length !== 4) return null;
  let out = 0;
  for (const raw of parts) {
    if (!/^\d{1,3}$/.test(raw)) return null;
    const part = Number(raw);
    if (part < 0 || part > 255) return null;
    out = (out * 256 + part) >>> 0;
  }
  return out >>> 0;
}

function ipv6BigInt(value) {
  let input = String(value || '').toLowerCase().split('%', 1)[0];
  if (!input || net.isIP(input) !== 6) return null;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(input);
  if (mapped) {
    const v4 = ipv4Number(mapped[1]);
    return v4 == null ? null : (0xffffn << 32n) | BigInt(v4);
  }
  const halves = input.split('::');
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves[1] ? halves[1].split(':') : [];
  const missing = 8 - left.length - right.length;
  if (missing < 0 || (halves.length === 1 && missing !== 0)) return null;
  const groups = [...left, ...Array(missing).fill('0'), ...right];
  if (groups.length !== 8) return null;
  let out = 0n;
  for (const group of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(group || '0')) return null;
    out = (out << 16n) | BigInt(parseInt(group || '0', 16));
  }
  return out;
}

function compileCidr(cidr) {
  const [rawAddress, rawPrefix] = String(cidr).split('/', 2);
  const address = normalize(rawAddress);
  const family = net.isIP(address);
  if (!family) return null;
  const bits = family === 4 ? 32 : 128;
  const prefix = rawPrefix == null || rawPrefix === '' ? bits : Number(rawPrefix);
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > bits) return null;
  if (family === 4) {
    const base = ipv4Number(address);
    const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
    const network = base & mask;
    return (ip) => {
      const candidate = ipv4Number(ip);
      return candidate != null && (candidate & mask) === network;
    };
  }
  const base = ipv6BigInt(address);
  const shift = BigInt(128 - prefix);
  const network = prefix === 0 ? 0n : (base >> shift);
  return (ip) => {
    const candidate = ipv6BigInt(ip);
    return candidate != null && (prefix === 0 || (candidate >> shift) === network);
  };
}

const PRESETS = Object.freeze({
  loopback: ['127.0.0.0/8', '::1/128'],
  linklocal: ['169.254.0.0/16', 'fe80::/10'],
  uniquelocal: ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', 'fc00::/7'],
});

export function compileTrustProxy(value) {
  if (value === true) return () => true;
  if (value === false || value == null || value === '') return () => false;
  if (typeof value === 'function') return value;
  if (Number.isInteger(value) && value >= 0) return (_ip, hop = 0) => hop < value;

  const rawList = Array.isArray(value) ? value : String(value).split(',');
  const expanded = [];
  for (const raw of rawList) {
    const item = String(raw).trim().toLowerCase();
    if (!item) continue;
    if (PRESETS[item]) expanded.push(...PRESETS[item]);
    else expanded.push(item);
  }
  const matchers = expanded.map((entry) => compileCidr(entry) || ((ip) => normalize(ip) === normalize(entry)));
  return (ip, hop = 0) => matchers.some((match) => match(ip, hop));
}

export function trustedProxy(options = {}) {
  const trust = compileTrustProxy(options.trust ?? options.proxies ?? options);
  return function trustedProxyMiddleware(req, _res, next) {
    const remote = normalize(req.socket?.remoteAddress || '');
    if (!trust(remote, 0)) return next();
    const forwardedFor = String(req.headers?.['x-forwarded-for'] || '')
      .split(',')
      .map((item) => normalize(item))
      .filter((item) => net.isIP(item));
    const protocol = String(req.headers?.['x-forwarded-proto'] || '').split(',')[0].trim();
    const hostname = String(req.headers?.['x-forwarded-host'] || '').split(',')[0].trim();
    if (protocol) req._protocolOverride = protocol.toLowerCase();
    if (hostname) req._hostnameOverride = hostname.replace(/:\d+$/, '');
    req._ipOverride = forwardedFor[0] || remote;
    req._ipsOverride = forwardedFor.length ? [...forwardedFor, remote].filter(Boolean) : [remote].filter(Boolean);
    req.clientIp = req._ipOverride;
    req.forwardedIps = forwardedFor;
    return next();
  };
}

export { normalize as normalizeProxyAddress };
