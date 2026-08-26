'use strict';

export function parseBytes(value, fallback = 1_048_576) {
  if (value == null) return fallback;
  if (typeof value === 'number') return Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : fallback;
  const match = /^(\d+(?:\.\d+)?)\s*(b|kb|kib|mb|mib|gb|gib)?$/i.exec(String(value).trim());
  if (!match) throw new TypeError(`Invalid byte limit '${value}'.`);
  const amount = Number(match[1]);
  const unit = (match[2] || 'b').toLowerCase();
  const factor = unit === 'gb' ? 1e9 : unit === 'gib' ? 1024 ** 3 : unit === 'mb' ? 1e6 : unit === 'mib' ? 1024 ** 2 : unit === 'kb' ? 1e3 : unit === 'kib' ? 1024 : 1;
  return Math.max(0, Math.trunc(amount * factor));
}

export function parseContentType(value) {
  const raw = String(value || '');
  const parts = raw.split(';');
  const type = parts.shift()?.trim().toLowerCase() || '';
  const parameters = Object.create(null);
  for (const part of parts) {
    const index = part.indexOf('=');
    if (index <= 0) continue;
    const key = part.slice(0, index).trim().toLowerCase();
    let item = part.slice(index + 1).trim();
    if (item.startsWith('"') && item.endsWith('"')) item = item.slice(1, -1).replace(/\\(["\\])/g, '$1');
    parameters[key] = item;
  }
  return { type, parameters };
}

export function matchesType(contentType, expected, req = null) {
  const type = String(contentType || '').toLowerCase();
  if (typeof expected === 'function') return !!expected(type, req);
  const list = Array.isArray(expected) ? expected : [expected];
  for (const raw of list) {
    const rule = String(raw || '').toLowerCase();
    if (rule === '*/*') return true;
    if (rule.endsWith('/*') && type.startsWith(rule.slice(0, -1))) return true;
    if (rule.startsWith('+') && type.endsWith(rule)) return true;
    if (rule === 'json' && (type === 'application/json' || type.endsWith('+json'))) return true;
    if (rule === type) return true;
  }
  return false;
}

export function safeCharset(value, fallback = 'utf8') {
  const charset = String(value || fallback).trim().toLowerCase().replace(/[_-]/g, '');
  if (charset === 'utf8' || charset === 'utf8bom') return 'utf8';
  if (charset === 'latin1' || charset === 'iso88591' || charset === 'windows1252') return 'latin1';
  if (charset === 'utf16le' || charset === 'ucs2') return 'utf16le';
  return null;
}
