'use strict';

import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import {
  access,
  lstat,
  mkdir,
  open,
  readFile,
  readdir,
  rename,
  stat,
  unlink,
} from 'node:fs/promises';
import { constants as fsConstants } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  PaymentPathSecurityError,
  PaymentStudioConfigurationError,
} from '../errors/PaymentStudioError.js';

export const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const SECRET_KEY = /(?:secret|password|passwd|passphrase|private.?key|api.?key|access.?key|refresh.?token|credential|authorization|cookie|encryption.?key|webhook.?secret|client.?secret|signing.?key|idempotency.?key|approval.?token)/i;
const CARD_KEY = /(?:card.?number|\bpan\b|primary.?account|cvv|cvc|security.?code|track.?data|magstripe|pin.?block)/i;
const PROVIDER_TOKEN_KEY = /(?:payment.?method.?token|source.?token|client.?secret|setup.?intent.?secret)/i;
const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const ISO_CURRENCY = /^[A-Z]{3}$/;

export function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export function object(value) {
  return isPlainObject(value) ? value : {};
}

export function array(value) {
  return value == null ? [] : (Array.isArray(value) ? value : [value]);
}

export function clone(value, options = {}, seen = new WeakMap(), depth = 0) {
  const maxDepth = Number.isSafeInteger(options.maxDepth) ? options.maxDepth : 48;
  if (depth > maxDepth) throw new TypeError(`Maximum object depth ${maxDepth} exceeded.`);
  if (value == null || ['string', 'number', 'boolean'].includes(typeof value)) return value;
  if (typeof value === 'bigint') {
    return options.bigint === 'number' && Number.isSafeInteger(Number(value))
      ? Number(value)
      : value.toString();
  }
  if (typeof value === 'function' || typeof value === 'symbol' || value === undefined) return undefined;
  if (value instanceof Date) return value.toISOString();
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
    return options.includeBuffers === true
      ? Buffer.from(value).toString('base64')
      : `[Bytes:${value.byteLength}]`;
  }
  if (value instanceof Error) return safeError(value);
  if (typeof value !== 'object') return String(value);
  if (seen.has(value)) {
    if (options.circular === 'throw') throw new TypeError('Circular value is not serializable.');
    return options.circularValue || '[Circular]';
  }
  seen.set(value, true);
  if (Array.isArray(value)) return value.map((item) => clone(item, options, seen, depth + 1));
  if (value instanceof Map) {
    return Object.fromEntries(Array.from(value, ([key, item]) => [
      String(key),
      clone(item, options, seen, depth + 1),
    ]));
  }
  if (value instanceof Set) return Array.from(value, (item) => clone(item, options, seen, depth + 1));

  const output = {};
  for (const key of Object.keys(value)) {
    if (BLOCKED_KEYS.has(key)) continue;
    const item = clone(value[key], options, seen, depth + 1);
    if (item !== undefined) output[key] = item;
  }
  return output;
}


export function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const item of Object.values(value)) deepFreeze(item);
  return value;
}

export function deepMerge(...sources) {
  const output = {};
  for (const source of sources) {
    if (!isPlainObject(source)) continue;
    for (const [key, value] of Object.entries(source)) {
      if (BLOCKED_KEYS.has(key) || value === undefined) continue;
      if (isPlainObject(value) && isPlainObject(output[key])) output[key] = deepMerge(output[key], value);
      else if (isPlainObject(value)) output[key] = deepMerge({}, value);
      else if (Array.isArray(value)) {
        output[key] = value.map((item) => isPlainObject(item) ? deepMerge({}, item) : item);
      } else output[key] = value;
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

export function integer(value, fallback = 0, minimum = Number.MIN_SAFE_INTEGER, maximum = Number.MAX_SAFE_INTEGER) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= minimum && parsed <= maximum ? parsed : fallback;
}

export function csv(value, fallback = []) {
  if (value == null || value === '') return [...fallback];
  return array(value)
    .flatMap((item) => String(item).split(','))
    .map((item) => item.trim())
    .filter(Boolean);
}

export function parseDuration(value, fallback = 0) {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, Math.trunc(value));
  const text = String(value ?? '').trim().toLowerCase();
  if (!text) return fallback;
  if (/^\d+$/.test(text)) return Number(text);
  const match = text.match(/^(\d+(?:\.\d+)?)\s*(ms|s|m|h|d|w)$/);
  if (!match) return fallback;
  const multipliers = { ms: 1, s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000, w: 604_800_000 };
  return Math.max(0, Math.trunc(Number(match[1]) * multipliers[match[2]]));
}

export function words(value) {
  return String(value || '')
    .replace(/\\/g, '/')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[^A-Za-z0-9/]+/g, ' ')
    .split(/[\s/]+/)
    .filter(Boolean);
}

export function pascal(value) {
  return words(value).map((part) => part[0].toUpperCase() + part.slice(1)).join('');
}

export function camel(value) {
  const result = pascal(value);
  return result ? result[0].toLowerCase() + result.slice(1) : '';
}

export function kebab(value) {
  return words(value).map((part) => part.toLowerCase()).join('-');
}

export function snake(value) {
  return words(value).map((part) => part.toLowerCase()).join('_');
}

export function dot(value) {
  return words(value).map((part) => part.toLowerCase()).join('.');
}

export function title(value) {
  return words(value).map((part) => part[0].toUpperCase() + part.slice(1).toLowerCase()).join(' ');
}

export function plural(value) {
  const input = String(value || '');
  if (!input) return input;
  if (/(s|x|z|ch|sh)$/i.test(input)) return `${input}es`;
  if (/[^aeiou]y$/i.test(input)) return `${input.slice(0, -1)}ies`;
  return `${input}s`;
}

export function normalizeRelative(value) {
  const normalized = String(value || '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .replace(/\/{2,}/g, '/');
  const segments = normalized.split('/').filter(Boolean);
  if (!segments.length || segments.some((segment) => segment === '.' || segment === '..' || BLOCKED_KEYS.has(segment))) {
    throw new PaymentPathSecurityError(`Unsafe relative path: ${value}`);
  }
  return segments.join('/');
}

export function ensureInside(root, candidate, label = 'path') {
  const resolvedRoot = path.resolve(String(root || process.cwd()));
  const resolved = path.resolve(String(candidate));
  if (resolved !== resolvedRoot && !resolved.startsWith(`${resolvedRoot}${path.sep}`)) {
    throw new PaymentPathSecurityError(`Refusing to resolve ${label} outside configured root.`, {
      details: { root: resolvedRoot, resolved },
    });
  }
  return resolved;
}

export async function exists(target) {
  try {
    await access(target, fsConstants.F_OK);
    return true;
  } catch {
    return false;
  }
}

export async function fileExists(target) {
  try {
    return (await stat(target)).isFile();
  } catch {
    return false;
  }
}

export async function directoryExists(target) {
  try {
    return (await stat(target)).isDirectory();
  } catch {
    return false;
  }
}

export async function assertNoSymlinkEscape(root, candidate) {
  const resolvedRoot = path.resolve(root);
  let current = resolvedRoot;
  const relative = path.relative(resolvedRoot, path.resolve(candidate));
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new PaymentPathSecurityError('Path escapes application root.');
  }
  for (const segment of relative.split(path.sep).filter(Boolean)) {
    current = path.join(current, segment);
    try {
      if ((await lstat(current)).isSymbolicLink()) {
        throw new PaymentPathSecurityError(`Symbolic-link target is not allowed: ${current}`);
      }
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
}

export async function walk(directory, options = {}, output = []) {
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return output;
    throw error;
  }
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === '.git' || entry.name.startsWith('.')) continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory() && options.recursive !== false) await walk(absolute, options, output);
    else if (entry.isFile() && (!options.extensions || options.extensions.includes(path.extname(entry.name)))) output.push(absolute);
  }
  return output;
}

export async function readJsonFile(file, fallback = undefined) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT' && fallback !== undefined) return fallback;
    throw error;
  }
}

export async function atomicWrite(file, data, options = {}) {
  const absolute = path.resolve(file);
  await mkdir(path.dirname(absolute), { recursive: true });
  const temporary = `${absolute}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`;
  const handle = await open(temporary, 'wx', options.mode ?? 0o600);
  try {
    await handle.writeFile(data);
    if (options.fsync !== false) await handle.sync();
  } finally {
    await handle.close();
  }
  await rename(temporary, absolute);
  return absolute;
}

export async function removeIfExists(file) {
  try {
    await unlink(file);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

export function stableNormalize(value, seen = new WeakSet()) {
  if (value == null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError('Non-finite number is not serializable.');
    return value;
  }
  if (typeof value === 'bigint') return value.toString();
  if (value instanceof Date) return value.toISOString();
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
    return { $bytes: Buffer.from(value).toString('base64') };
  }
  if (typeof value === 'function' || typeof value === 'symbol' || value === undefined) return undefined;
  if (typeof value !== 'object') return String(value);
  if (seen.has(value)) throw new TypeError('Circular value is not serializable.');
  seen.add(value);

  let output;
  if (Array.isArray(value)) output = value.map((item) => stableNormalize(item, seen));
  else if (value instanceof Map) {
    output = Object.fromEntries(
      Array.from(value.entries())
        .sort(([a], [b]) => String(a).localeCompare(String(b)))
        .map(([key, item]) => [String(key), stableNormalize(item, seen)]),
    );
  } else if (value instanceof Set) output = Array.from(value, (item) => stableNormalize(item, seen));
  else {
    output = {};
    for (const key of Object.keys(value).sort()) {
      if (BLOCKED_KEYS.has(key)) continue;
      const item = stableNormalize(value[key], seen);
      if (item !== undefined) output[key] = item;
    }
  }
  seen.delete(value);
  return output;
}

export function stableStringify(value, space = 0) {
  return JSON.stringify(stableNormalize(value), null, space);
}

export function sha256(value) {
  return createHash('sha256').update(Buffer.isBuffer(value) ? value : String(value)).digest('hex');
}

export function hmacSha256(value, key) {
  return createHmac('sha256', key).update(Buffer.isBuffer(value) ? value : String(value)).digest('hex');
}

export function randomId(prefix = 'pay') {
  return `${prefix}_${Date.now().toString(36)}_${randomBytes(12).toString('base64url')}`;
}

export function secureEqual(a, b) {
  const aa = Buffer.from(String(a || ''));
  const bb = Buffer.from(String(b || ''));
  return aa.length === bb.length && timingSafeEqual(aa, bb);
}

export function validateCurrency(value) {
  return ISO_CURRENCY.test(String(value || '').toUpperCase());
}

export function normalizeCurrency(value, fallback = 'USD') {
  const currency = String(value || fallback).trim().toUpperCase();
  if (!validateCurrency(currency)) throw new TypeError(`Invalid ISO currency: ${value}`);
  return currency;
}

export function validateMinorAmount(value, options = {}) {
  const amount = Number(value);
  return Number.isSafeInteger(amount)
    && (options.allowNegative === true || amount >= 0)
    && amount <= (options.maximum ?? Number.MAX_SAFE_INTEGER);
}

export function normalizeMinorAmount(value, options = {}) {
  const amount = Number(value);
  if (!validateMinorAmount(amount, options)) {
    throw new TypeError('Payment amount must be a safe integer in minor units.');
  }
  return amount;
}

export function currencyExponent(currency) {
  return new Set([
    'BIF', 'CLP', 'DJF', 'GNF', 'ISK', 'JPY', 'KMF', 'KRW', 'PYG', 'RWF', 'UGX', 'VND', 'VUV', 'XAF', 'XOF', 'XPF',
  ]).has(String(currency).toUpperCase()) ? 0 : 2;
}

export function formatMoney(amountMinor, currency = 'USD', locale = 'en-US') {
  const normalizedCurrency = normalizeCurrency(currency);
  const exponent = currencyExponent(normalizedCurrency);
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: normalizedCurrency,
    minimumFractionDigits: exponent,
    maximumFractionDigits: exponent,
  }).format(Number(amountMinor) / (10 ** exponent));
}

export function validateEmail(value) {
  return EMAIL_RE.test(String(value || '').trim());
}

export function redact(value, options = {}, seen = new WeakSet()) {
  if (Array.isArray(value)) return value.map((item) => redact(item, options, seen));
  if (!value || typeof value !== 'object') return redactScalar(value, options);
  if (seen.has(value)) return '[Circular]';
  seen.add(value);
  const output = {};
  for (const [key, item] of Object.entries(value)) {
    if (BLOCKED_KEYS.has(key)) continue;
    if (SECRET_KEY.test(key) || CARD_KEY.test(key)) output[key] = item ? '[redacted]' : item;
    else if (PROVIDER_TOKEN_KEY.test(key)) output[key] = item ? '[provider-token]' : item;
    else if (options.redactEmail !== false && /^(?:email|customer_email|receipt_email)$/i.test(key)) output[key] = maskEmail(item);
    else output[key] = redact(item, options, seen);
  }
  return output;
}

function redactScalar(value, options) {
  if (typeof value !== 'string') return value;
  const digits = value.replace(/\D/g, '');
  if (digits.length >= 13 && digits.length <= 19 && luhn(digits)) {
    return options.allowCardLike === true ? value : '[redacted-card-like]';
  }
  return value;
}

export function maskEmail(value) {
  const text = String(value || '');
  const [local, domain] = text.split('@');
  if (!domain) return text ? '[redacted]' : text;
  return `${local.slice(0, 1)}***@${domain}`;
}

export function maskProviderReference(value) {
  const text = String(value || '');
  if (text.length <= 8) return text ? '***' : text;
  return `${text.slice(0, 4)}…${text.slice(-4)}`;
}

export function safeError(error) {
  return error ? {
    name: error.name || 'Error',
    code: error.code || null,
    message: error.message || String(error),
    retryable: error.retryable === true,
    details: error.details ? redact(clone(error.details)) : null,
  } : null;
}

export function luhn(value) {
  let sum = 0;
  let alternate = false;
  const text = String(value);
  for (let index = text.length - 1; index >= 0; index -= 1) {
    let digit = Number(text[index]);
    if (!Number.isInteger(digit)) return false;
    if (alternate) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    alternate = !alternate;
  }
  return sum % 10 === 0;
}

export function assertNoRawCardData(value, pathName = '$', seen = new WeakSet()) {
  if (value == null) return;
  if (typeof value === 'string') {
    const digits = value.replace(/\D/g, '');
    if (digits.length >= 13 && digits.length <= 19 && luhn(digits)) {
      throw new PaymentStudioConfigurationError(`Raw card-like value rejected at ${pathName}.`, {
        code: 'PAYMENT_RAW_CARD_REJECTED',
      });
    }
    return;
  }
  if (typeof value !== 'object') return;
  if (seen.has(value)) return;
  seen.add(value);
  for (const [key, item] of Object.entries(value)) {
    if (CARD_KEY.test(key)) {
      throw new PaymentStudioConfigurationError(`Raw card field [${pathName}.${key}] is forbidden.`, {
        code: 'PAYMENT_RAW_CARD_REJECTED',
      });
    }
    assertNoRawCardData(item, `${pathName}.${key}`, seen);
  }
}

export function safeResolve(app, key, fallback = null) {
  try {
    return app?.resolve?.(key) ?? app?.container?.resolve?.(key) ?? fallback;
  } catch {
    return fallback;
  }
}

export function configGet(config, key, fallback = undefined) {
  try {
    const value = config?.get?.(key);
    return value === undefined ? fallback : value;
  } catch {
    return deepGet(config, key, fallback);
  }
}

export function importFile(file) {
  return import(`${pathToFileURL(file).href}?rn=${Date.now()}`);
}

export function callFirst(targets, methods, args = [], fallback = undefined) {
  for (const target of array(targets)) {
    for (const method of array(methods)) {
      if (typeof target?.[method] === 'function') return target[method](...args);
    }
  }
  return fallback;
}

export default {
  isPlainObject,
  object,
  array,
  clone,
  deepFreeze,
  deepMerge,
  deepGet,
  deepSet,
  parseBool,
  integer,
  csv,
  parseDuration,
  words,
  pascal,
  camel,
  kebab,
  snake,
  dot,
  title,
  plural,
  normalizeRelative,
  ensureInside,
  exists,
  fileExists,
  directoryExists,
  assertNoSymlinkEscape,
  walk,
  readJsonFile,
  atomicWrite,
  removeIfExists,
  stableNormalize,
  stableStringify,
  sha256,
  hmacSha256,
  randomId,
  secureEqual,
  validateCurrency,
  normalizeCurrency,
  validateMinorAmount,
  normalizeMinorAmount,
  currencyExponent,
  formatMoney,
  validateEmail,
  redact,
  maskEmail,
  maskProviderReference,
  safeError,
  luhn,
  assertNoRawCardData,
  safeResolve,
  configGet,
  importFile,
  callFirst,
};
