'use strict';

import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { access, lstat, mkdir, open, readFile, readdir, rename, rm, stat } from 'node:fs/promises';
import { constants as fsConstants } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PhonePathSecurityError, PhoneStudioConfigurationError } from '../errors/PhoneStudioError.js';

export const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const SECRET_KEY = /(?:secret|password|passwd|passphrase|private.?key|api.?key|access.?key|refresh.?token|credential|authorization|cookie|signing.?key|webhook.?secret|account.?sid|auth.?token)/i;
const VERIFICATION_KEY = /(?:verification|otp|one.?time|passcode|security.?code|login.?code|reset.?code)/i;
const PHONE_KEY = /(?:^|_)(?:to|from|phone|recipient|destination|sender|msisdn|number)(?:$|_)/i;
const E164_RE = /^\+[1-9]\d{6,14}$/;
const URL_RE = /^(?:https?:\/\/|tel:|sms:)/i;

export function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}
export function object(value) { return isPlainObject(value) ? value : {}; }
export function array(value) { return value == null ? [] : (Array.isArray(value) ? value : [value]); }

export function clone(value, options = {}, seen = new WeakMap(), depth = 0) {
  const maxDepth = Number.isSafeInteger(options.maxDepth) ? options.maxDepth : 48;
  if (depth > maxDepth) throw new TypeError(`Maximum object depth ${maxDepth} exceeded.`);
  if (value == null || ['string', 'number', 'boolean'].includes(typeof value)) return value;
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'function' || typeof value === 'symbol' || value === undefined) return undefined;
  if (value instanceof Date) return value.toISOString();
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
    return options.includeBuffers === true ? Buffer.from(value).toString('base64') : `[Bytes:${value.byteLength}]`;
  }
  if (value instanceof Error) return safeError(value);
  if (typeof value !== 'object') return String(value);
  if (seen.has(value)) {
    if (options.circular === 'throw') throw new TypeError('Circular value is not serializable.');
    return options.circularValue || '[Circular]';
  }
  seen.set(value, true);
  if (Array.isArray(value)) return value.map((item) => clone(item, options, seen, depth + 1));
  if (value instanceof Map) return Object.fromEntries(Array.from(value, ([key, item]) => [String(key), clone(item, options, seen, depth + 1)]));
  if (value instanceof Set) return Array.from(value, (item) => clone(item, options, seen, depth + 1));
  const output = {};
  for (const key of Object.keys(value)) {
    if (BLOCKED_KEYS.has(key)) continue;
    const item = clone(value[key], options, seen, depth + 1);
    if (item !== undefined) output[key] = item;
  }
  return output;
}
export function deepFreeze(value) { if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value; Object.freeze(value); for (const item of Object.values(value)) deepFreeze(item); return value; }
export function deepMerge(...sources) {
  const output = {};
  for (const source of sources) {
    if (!isPlainObject(source)) continue;
    for (const [key, value] of Object.entries(source)) {
      if (BLOCKED_KEYS.has(key) || value === undefined) continue;
      if (isPlainObject(value) && isPlainObject(output[key])) output[key] = deepMerge(output[key], value);
      else if (isPlainObject(value)) output[key] = deepMerge({}, value);
      else if (Array.isArray(value)) output[key] = value.map((item) => isPlainObject(item) ? deepMerge({}, item) : item);
      else output[key] = value;
    }
  }
  return output;
}
export function deepGet(target, key, fallback = undefined) {
  if (!target || !key) return fallback;
  let current = target;
  for (const part of String(key).split('.').filter(Boolean)) {
    if (!current || typeof current !== 'object' || !(part in current)) return fallback;
    current = current[part];
  }
  return current === undefined ? fallback : current;
}
export function deepSet(target, key, value) {
  const parts = String(key || '').split('.').filter(Boolean);
  if (!parts.length) return target;
  let current = target;
  for (let index = 0; index < parts.length - 1; index += 1) {
    const part = parts[index];
    if (BLOCKED_KEYS.has(part)) throw new TypeError(`Blocked object key: ${part}`);
    if (!isPlainObject(current[part])) current[part] = {};
    current = current[part];
  }
  const final = parts.at(-1);
  if (BLOCKED_KEYS.has(final)) throw new TypeError(`Blocked object key: ${final}`);
  current[final] = value;
  return target;
}
export function parseBool(value, fallback = false) {
  if (value === true || value === false) return value;
  if (value == null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (['1', 'true', 'yes', 'y', 'on', 'enabled', 'enable'].includes(normalized)) return true;
  if (['0', 'false', 'no', 'n', 'off', 'disabled', 'disable'].includes(normalized)) return false;
  return fallback;
}
export function integer(value, fallback = 0, minimum = Number.MIN_SAFE_INTEGER, maximum = Number.MAX_SAFE_INTEGER) { const parsed = Number(value); return Number.isSafeInteger(parsed) && parsed >= minimum && parsed <= maximum ? parsed : fallback; }
export function csv(value, fallback = []) { if (value == null || value === '') return [...fallback]; return array(value).flatMap((item) => String(item).split(',')).map((item) => item.trim()).filter(Boolean); }
export function parseDuration(value, fallback = 0) { if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, Math.trunc(value)); const text = String(value ?? '').trim().toLowerCase(); if (!text) return fallback; if (/^\d+$/.test(text)) return Number(text); const match = text.match(/^(\d+(?:\.\d+)?)\s*(ms|s|m|h|d|w)$/); if (!match) return fallback; const multipliers = { ms: 1, s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000, w: 604_800_000 }; return Math.max(0, Math.trunc(Number(match[1]) * multipliers[match[2]])); }
export function words(value) { return String(value || '').replace(/\\/g, '/').replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[^A-Za-z0-9/]+/g, ' ').split(/[\s/]+/).filter(Boolean); }
export function pascal(value) { return words(value).map((part) => part[0].toUpperCase() + part.slice(1)).join(''); }
export function camel(value) { const result = pascal(value); return result ? result[0].toLowerCase() + result.slice(1) : ''; }
export function kebab(value) { return words(value).map((part) => part.toLowerCase()).join('-'); }
export function snake(value) { return words(value).map((part) => part.toLowerCase()).join('_'); }
export function title(value) { return words(value).map((part) => part[0].toUpperCase() + part.slice(1).toLowerCase()).join(' '); }
export function normalizeRelative(value) { const normalized = String(value || '').replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/{2,}/g, '/'); const segments = normalized.split('/').filter(Boolean); if (!segments.length || segments.some((segment) => segment === '.' || segment === '..' || BLOCKED_KEYS.has(segment))) throw new PhonePathSecurityError(`Unsafe relative path: ${value}`); return segments.join('/'); }
export function ensureInside(root, candidate, label = 'path') { const resolvedRoot = path.resolve(String(root || process.cwd())); const resolved = path.resolve(String(candidate)); if (resolved !== resolvedRoot && !resolved.startsWith(`${resolvedRoot}${path.sep}`)) throw new PhonePathSecurityError(`Refusing to resolve ${label} outside configured root.`, { details: { root: resolvedRoot, resolved } }); return resolved; }
export async function exists(target) { try { await access(target, fsConstants.F_OK); return true; } catch { return false; } }
export async function fileExists(target) { try { return (await stat(target)).isFile(); } catch { return false; } }
export async function directoryExists(target) { try { return (await stat(target)).isDirectory(); } catch { return false; } }
export async function assertNoSymlinkEscape(root, candidate) { const resolvedRoot = path.resolve(root); let current = resolvedRoot; const relative = path.relative(resolvedRoot, path.resolve(candidate)); if (relative.startsWith('..') || path.isAbsolute(relative)) throw new PhonePathSecurityError('Path escapes the configured root.'); for (const part of relative.split(path.sep).slice(0, -1)) { current = path.join(current, part); try { if ((await lstat(current)).isSymbolicLink()) throw new PhonePathSecurityError(`Refusing to traverse symlinked directory: ${current}`); } catch (error) { if (error.code === 'ENOENT') break; throw error; } } }
export async function walk(root, options = {}, output = []) { let entries; try { entries = await readdir(root, { withFileTypes: true }); } catch (error) { if (error.code === 'ENOENT') return output; throw error; } for (const entry of entries) { if (options.ignore?.includes?.(entry.name)) continue; const absolute = path.join(root, entry.name); if (entry.isDirectory()) await walk(absolute, options, output); else if (entry.isFile() && (!options.extensions || options.extensions.some((ext) => entry.name.endsWith(ext)))) output.push(absolute); } return output; }
export async function readJsonFile(file, fallback = undefined) { try { return JSON.parse(await readFile(file, 'utf8')); } catch (error) { if (error.code === 'ENOENT' && fallback !== undefined) return fallback; throw error; } }
export async function atomicWrite(file, data, options = {}) { await mkdir(path.dirname(file), { recursive: true, mode: 0o755 }); await assertNoSymlinkEscape(options.root || path.dirname(file), file).catch((error) => { if (options.root) throw error; }); const temporary = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`); const handle = await open(temporary, 'wx', options.mode || 0o644); try { await handle.writeFile(data); await handle.sync(); } finally { await handle.close(); } await rename(temporary, file); return file; }
export async function removeIfExists(file) { await rm(file, { force: true, recursive: false }); }
export function stableNormalize(value, seen = new WeakSet()) { if (value == null || typeof value !== 'object') return value instanceof Date ? value.toISOString() : value; if (seen.has(value)) throw new TypeError('Circular value is not stable-serializable.'); seen.add(value); if (Array.isArray(value)) return value.map((item) => stableNormalize(item, seen)); const output = {}; for (const key of Object.keys(value).sort()) { if (BLOCKED_KEYS.has(key) || value[key] === undefined || typeof value[key] === 'function') continue; output[key] = stableNormalize(value[key], seen); } return output; }
export function stableStringify(value, spacing = 0) { return JSON.stringify(stableNormalize(value), null, spacing); }
export function sha256(value) { return createHash('sha256').update(Buffer.isBuffer(value) ? value : String(value)).digest('hex'); }
export function hmacSha256(value, secret) { return createHmac('sha256', secret).update(Buffer.isBuffer(value) ? value : String(value)).digest('hex'); }
export function randomId(prefix = 'rn_phone') { return `${prefix}_${Date.now().toString(36)}_${randomBytes(12).toString('hex')}`; }
export function secureEqual(a, b) { const left = Buffer.from(String(a ?? '')); const right = Buffer.from(String(b ?? '')); return left.length === right.length && timingSafeEqual(left, right); }

export function normalizePhoneNumber(value, options = {}) {
  const text = String(value || '').trim();
  if (!text) return '';
  const cleaned = text.startsWith('+') ? `+${text.slice(1).replace(/\D/g, '')}` : text.replace(/\D/g, '');
  if (cleaned.startsWith('+')) return cleaned;
  const country = String(options.defaultCountryCode || '').replace(/\D/g, '');
  return country ? `+${country}${cleaned}` : cleaned;
}
export function isE164(value) { return E164_RE.test(String(value || '').trim()); }
export function maskPhone(value) { const text = String(value || '').trim(); const digits = text.replace(/\D/g, ''); if (!digits) return ''; if (digits.length <= 4) return `••${digits.slice(-2)}`; const prefix = text.startsWith('+') ? `+${digits.slice(0, Math.min(2, digits.length - 4))}` : ''; return `${prefix}••••••${digits.slice(-4)}`; }
export function recipientHash(value, secret = '') { const normalized = normalizePhoneNumber(value); return secret ? hmacSha256(normalized, secret) : sha256(normalized); }
export function isUrl(value, options = {}) { return validateUrl(value, options); }
export function validateUrl(value, options = {}) { const text = String(value || '').trim(); if (!text) return false; if (!URL_RE.test(text)) return false; try { const url = new URL(text); return options.requireHttps === true ? url.protocol === 'https:' : ['http:', 'https:', 'tel:', 'sms:'].includes(url.protocol); } catch { return /^tel:|^sms:/i.test(text); } }
export function hasUnsafeControlCharacters(value) { return detectControlCharacters(value).length > 0; }
export function detectControlCharacters(value) { const result = []; const text = String(value ?? ''); for (let index = 0; index < text.length; index += 1) { const code = text.charCodeAt(index); if ((code < 0x20 && ![0x09, 0x0a, 0x0d].includes(code)) || code === 0x7f) result.push({ index, code }); } return result; }
export function normalizeText(value, options = {}) { let text = String(value ?? '').replace(/\r\n?/g, '\n'); if (options.unicode !== false) text = text.normalize(options.unicodeForm || 'NFC'); text = text.replace(/[\t ]+\n/g, '\n').replace(/\n{3,}/g, '\n\n'); if (options.trim !== false) text = text.trim(); return text; }
export function byteLength(value) { return Buffer.byteLength(String(value ?? ''), 'utf8'); }

export function redact(value, options = {}, seen = new WeakSet()) {
  if (Array.isArray(value)) return value.map((item) => redact(item, options, seen));
  if (!value || typeof value !== 'object') return typeof value === 'string' && isE164(value) ? maskPhone(value) : value;
  if (seen.has(value)) return '[Circular]';
  seen.add(value);
  const output = {};
  for (const [key, item] of Object.entries(value)) {
    if (BLOCKED_KEYS.has(key)) continue;
    if (SECRET_KEY.test(key)) output[key] = item ? '[redacted]' : item;
    else if (VERIFICATION_KEY.test(key) && options.includeVerification !== true) output[key] = item ? '[sensitive-code]' : item;
    else if (PHONE_KEY.test(key) && options.includeRecipients !== true) output[key] = typeof item === 'string' ? maskPhone(item) : redact(item, options, seen);
    else output[key] = redact(item, options, seen);
  }
  return output;
}
export function safeError(error) { return error ? { name: error.name || 'Error', code: error.code || null, message: error.message || String(error), retryable: error.retryable === true, details: error.details ? redact(clone(error.details)) : null } : null; }
export function assertNoVerificationSecrets(value, pathName = '$', seen = new WeakSet()) { if (!value || typeof value !== 'object') return; if (seen.has(value)) return; seen.add(value); for (const [key, item] of Object.entries(value)) { if (VERIFICATION_KEY.test(key) && typeof item === 'string' && /^\d{4,10}$/.test(item)) throw new PhoneStudioConfigurationError(`Verification code must be marked sensitive at ${pathName}.${key}.`, { code: 'PHONE_VERIFICATION_SECRET_UNDECLARED' }); assertNoVerificationSecrets(item, `${pathName}.${key}`, seen); } }
export function safeResolve(app, key, fallback = null) { try { return app?.resolve?.(key) ?? app?.container?.resolve?.(key) ?? fallback; } catch { return fallback; } }
export function configGet(config, key, fallback = undefined) { try { const value = config?.get?.(key); return value === undefined ? fallback : value; } catch { return deepGet(config, key, fallback); } }
export function importFile(file) { return import(`${pathToFileURL(file).href}?rn=${Date.now()}_${Math.random()}`); }
export function callFirst(targets, methods, args = [], fallback = undefined) { for (const target of array(targets)) for (const method of array(methods)) if (typeof target?.[method] === 'function') return target[method](...args); return fallback; }
export async function onceAbort(signal) { if (!signal) return new Promise(() => {}); if (signal.aborted) return signal.reason; await new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true })); return signal.reason; }

export default { isPlainObject, object, array, clone, deepFreeze, deepMerge, deepGet, deepSet, parseBool, integer, csv, parseDuration, words, pascal, camel, kebab, snake, title, normalizeRelative, ensureInside, exists, fileExists, directoryExists, assertNoSymlinkEscape, walk, readJsonFile, atomicWrite, removeIfExists, stableNormalize, stableStringify, sha256, hmacSha256, randomId, secureEqual, normalizePhoneNumber, isE164, maskPhone, recipientHash, isUrl, validateUrl, hasUnsafeControlCharacters, detectControlCharacters, normalizeText, byteLength, redact, safeError, assertNoVerificationSecrets, safeResolve, configGet, importFile, callFirst, onceAbort };
