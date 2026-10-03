'use strict';

export function appendVary(current, field) {
  const values = Array.isArray(field) ? field : String(field || '').split(',');
  const currentText = Array.isArray(current) ? current.join(', ') : String(current || '').trim();
  if (currentText === '*') return '*';
  const out = [];
  const seen = new Set();
  for (const item of currentText.split(',')) {
    const value = item.trim();
    if (!value) continue;
    const key = value.toLowerCase();
    if (!seen.has(key)) { seen.add(key); out.push(value); }
  }
  for (const item of values) {
    const value = String(item || '').trim();
    if (!value) continue;
    if (value === '*') return '*';
    const key = value.toLowerCase();
    if (!seen.has(key)) { seen.add(key); out.push(value); }
  }
  return out.join(', ');
}

export function splitHeaderTokens(value) {
  if (Array.isArray(value)) value = value.join(',');
  return String(value || '').split(',').map((entry) => entry.trim()).filter(Boolean);
}

export function headerHasToken(value, token) {
  const target = String(token).toLowerCase();
  return splitHeaderTokens(value).some((entry) => entry.toLowerCase() === target);
}

export function parseQualityHeader(value) {
  const out = [];
  let order = 0;
  for (const raw of splitHeaderTokens(value)) {
    const segments = raw.split(';');
    const token = segments.shift().trim().toLowerCase();
    if (!token) continue;
    let q = 1;
    const params = Object.create(null);
    for (const segment of segments) {
      const i = segment.indexOf('=');
      const key = (i === -1 ? segment : segment.slice(0, i)).trim().toLowerCase();
      const val = (i === -1 ? '' : segment.slice(i + 1)).trim().replace(/^"|"$/g, '');
      if (!key) continue;
      params[key] = val;
      if (key === 'q') {
        const n = Number(val);
        q = Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0;
      }
    }
    out.push({ token, q, params, order: order++ });
  }
  return out;
}

export function negotiateEncoding(value, supported = ['br', 'gzip']) {
  const parsed = parseQualityHeader(value);
  if (!parsed.length) return { encoding: null, identityAllowed: true, acceptable: true };

  const qualities = new Map();
  let wildcard = null;
  let identity = null;
  for (const item of parsed) {
    if (item.token === '*') wildcard = item;
    else if (item.token === 'identity') identity = item;
    else if (!qualities.has(item.token)) qualities.set(item.token, item);
  }

  let best = null;
  for (let i = 0; i < supported.length; i++) {
    const encoding = supported[i];
    const item = qualities.get(encoding) || wildcard;
    const q = item ? item.q : 0;
    if (q <= 0) continue;
    if (!best || q > best.q || (q === best.q && i < best.preference)) {
      best = { encoding, q, preference: i };
    }
  }

  const identityQ = identity ? identity.q : (wildcard && wildcard.q === 0 ? 1 : 1);
  return {
    encoding: best?.encoding || null,
    identityAllowed: identityQ > 0,
    acceptable: !!best || identityQ > 0,
  };
}

export function parseContentType(value) {
  const parts = String(value || '').split(';');
  const type = parts.shift().trim().toLowerCase();
  const parameters = Object.create(null);
  for (const part of parts) {
    const i = part.indexOf('=');
    if (i === -1) continue;
    const key = part.slice(0, i).trim().toLowerCase();
    const val = part.slice(i + 1).trim().replace(/^"|"$/g, '');
    if (key) parameters[key] = val;
  }
  return { type, parameters };
}

export function matchMediaType(actual, expected) {
  const type = String(actual || '').toLowerCase();
  if (typeof expected === 'function') return !!expected(type);
  const list = Array.isArray(expected) ? expected : [expected];
  for (const item of list) {
    const pattern = String(item || '').trim().toLowerCase();
    if (!pattern) continue;
    if (pattern === '*/*') return true;
    if (pattern.startsWith('+')) { if (type.endsWith(pattern)) return true; continue; }
    if (pattern.endsWith('/*') && type.startsWith(pattern.slice(0, -1))) return true;
    if (pattern.startsWith('*/') && type.endsWith(pattern.slice(1))) return true;
    if (pattern === type) return true;
  }
  return false;
}
