'use strict';

export function parseContentType(value) {
  const raw = String(value || '');
  const parts = raw.split(';');
  const type = (parts.shift() || '').trim().toLowerCase();
  const parameters = Object.create(null);
  for (const part of parts) {
    const eq = part.indexOf('=');
    const key = (eq === -1 ? part : part.slice(0, eq)).trim().toLowerCase();
    if (!key) continue;
    let parameter = eq === -1 ? '' : part.slice(eq + 1).trim();
    if (parameter.length >= 2 && parameter.startsWith('"') && parameter.endsWith('"')) parameter = parameter.slice(1, -1);
    parameters[key] = parameter;
  }
  return { type, parameters, charset: parameters.charset?.toLowerCase() || null };
}

export function matchesContentType(actual, expected) {
  const type = String(actual || '').toLowerCase();
  if (typeof expected === 'function') return !!expected(type);
  const list = Array.isArray(expected) ? expected : [expected];
  for (const raw of list) {
    const candidate = String(raw || '').toLowerCase();
    if (candidate === '*/*') return true;
    if (candidate.endsWith('/*') && type.startsWith(candidate.slice(0, -1))) return true;
    if (candidate.startsWith('*/+') && type.endsWith(candidate.slice(2))) return true;
    if (candidate === type) return true;
    if (candidate === 'application/json' && type.endsWith('+json')) return true;
  }
  return false;
}
