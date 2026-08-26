'use strict';

export function appendHeaderToken(current, token) {
  const value = String(token || '').trim();
  if (!value) return current == null ? '' : String(current);
  if (current == null || current === '') return value;
  const existing = Array.isArray(current) ? current.join(', ') : String(current);
  if (existing.trim() === '*') return '*';
  const target = value.toLowerCase();
  for (const entry of existing.split(',')) {
    if (entry.trim().toLowerCase() === target) return existing;
  }
  return `${existing}, ${value}`;
}

export function splitHeaderTokens(value) {
  if (value == null || value === '') return [];
  const input = Array.isArray(value) ? value.join(',') : String(value);
  return input.split(',').map((entry) => entry.trim()).filter(Boolean);
}

export function parseQualityHeader(value) {
  const tokens = splitHeaderTokens(value);
  const output = [];
  for (let index = 0; index < tokens.length; index++) {
    const parts = tokens[index].split(';');
    const token = parts.shift().trim().toLowerCase();
    if (!token) continue;
    let q = 1;
    const params = Object.create(null);
    for (const raw of parts) {
      const eq = raw.indexOf('=');
      const key = (eq === -1 ? raw : raw.slice(0, eq)).trim().toLowerCase();
      if (!key) continue;
      let parameter = eq === -1 ? '' : raw.slice(eq + 1).trim();
      if (parameter.length >= 2 && parameter.startsWith('"') && parameter.endsWith('"')) {
        parameter = parameter.slice(1, -1);
      }
      params[key] = parameter;
      if (key === 'q') {
        const parsed = Number(parameter);
        q = Number.isFinite(parsed) ? Math.max(0, Math.min(1, parsed)) : 0;
      }
    }
    output.push({ token, q, params, index });
  }
  output.sort((a, b) => b.q - a.q || a.index - b.index);
  return output;
}

export function qualityFor(header, candidate) {
  const normalized = String(candidate || '').toLowerCase();
  let wildcard = null;
  for (const item of parseQualityHeader(header)) {
    if (item.token === normalized) return item.q;
    if (item.token === '*') wildcard = item.q;
  }
  return wildcard ?? (normalized === 'identity' ? 1 : 0);
}

export function negotiateEncoding(header, supported = ['br', 'gzip']) {
  const parsed = parseQualityHeader(header);
  if (parsed.length === 0) return { encoding: null, acceptable: true };

  let best = null;
  let bestQ = -1;
  let wildcardQ = null;
  let identityQ = null;
  const explicit = new Map();

  for (const item of parsed) {
    if (item.token === '*') wildcardQ = item.q;
    else if (item.token === 'identity') identityQ = item.q;
    else if (!explicit.has(item.token)) explicit.set(item.token, item.q);
  }

  for (let index = 0; index < supported.length; index++) {
    const encoding = String(supported[index]).toLowerCase();
    const q = explicit.has(encoding) ? explicit.get(encoding) : (wildcardQ ?? 0);
    if (q > bestQ && q > 0) {
      best = encoding;
      bestQ = q;
    }
  }

  const identity = identityQ ?? (wildcardQ === 0 ? 1 : 1);
  if (best && bestQ >= identity) return { encoding: best, acceptable: true };
  if (identity > 0) return { encoding: null, acceptable: true };
  if (best) return { encoding: best, acceptable: true };
  return { encoding: null, acceptable: false };
}

export function parseCookieHeader(value, { decode = true, maxCookies = 256 } = {}) {
  const output = Object.create(null);
  if (typeof value !== 'string' || !value) return output;
  const parts = value.split(';');
  const limit = Math.min(parts.length, Math.max(0, maxCookies));
  for (let i = 0; i < limit; i++) {
    const part = parts[i];
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim();
    if (!key || key === '__proto__' || key === 'prototype' || key === 'constructor') continue;
    const raw = part.slice(eq + 1).trim();
    if (!decode) {
      output[key] = raw;
      continue;
    }
    try { output[key] = decodeURIComponent(raw); }
    catch { output[key] = raw; }
  }
  return output;
}

export function serializeCookie(name, value, options = {}) {
  const key = String(name || '').trim();
  if (!key || /[\x00-\x20\x7f()<>@,;:\\"/\[\]?={}]/.test(key)) {
    throw new TypeError('Invalid cookie name');
  }
  const encoder = typeof options.encode === 'function' ? options.encode : encodeURIComponent;
  let output = `${key}=${encoder(String(value ?? ''))}`;
  if (options.maxAge != null) output += `; Max-Age=${Math.max(0, Math.trunc(Number(options.maxAge)))}`;
  if (options.domain) output += `; Domain=${options.domain}`;
  if (options.path) output += `; Path=${options.path}`;
  if (options.expires instanceof Date) output += `; Expires=${options.expires.toUTCString()}`;
  if (options.httpOnly) output += '; HttpOnly';
  if (options.secure) output += '; Secure';
  if (options.partitioned) output += '; Partitioned';
  if (options.priority) {
    const p = String(options.priority).toLowerCase();
    output += `; Priority=${p === 'low' ? 'Low' : p === 'medium' ? 'Medium' : 'High'}`;
  }
  if (options.sameSite != null) {
    const raw = options.sameSite === true ? 'Strict' : String(options.sameSite);
    const lower = raw.toLowerCase();
    output += `; SameSite=${lower === 'lax' ? 'Lax' : lower === 'none' ? 'None' : 'Strict'}`;
  }
  return output;
}
