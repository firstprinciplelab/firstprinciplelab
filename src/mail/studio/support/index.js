'use strict';

const { createHash, randomBytes } = require('node:crypto');
const { access, mkdir, readFile, readdir, rename, stat, writeFile } = require('node:fs/promises');
const { constants: fsConstants } = require('node:fs');
const path = require('node:path');
const { MailPathSecurityError } = require('../errors/MailStudioError');

const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const SECRET_KEY = /secret|password|passphrase|private.?key|api.?key|access.?key|refresh.?token|credential|signature/i;
const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const URL_RE = /^(?:https?:\/\/|mailto:|tel:|\/|#)/i;

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function object(value) { return isPlainObject(value) ? value : {}; }
function array(value) { return value == null ? [] : (Array.isArray(value) ? value : [value]); }

function clone(value, options = {}, seen = new WeakMap(), depth = 0) {
  const maxDepth = Number.isSafeInteger(options.maxDepth) ? options.maxDepth : 64;
  if (depth > maxDepth) return '[MaxDepth]';
  if (value == null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return value;
  if (typeof value === 'bigint') return `${value}n`;
  if (typeof value === 'function' || typeof value === 'symbol') return undefined;
  if (value instanceof Date) return value.toISOString();
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
    if (options.includeBuffers === true) return Buffer.from(value).toString('base64');
    return `[Bytes:${value.byteLength}]`;
  }
  if (value instanceof Error) return { name: value.name, message: value.message, code: value.code || null };
  if (typeof value !== 'object') return String(value);
  if (seen.has(value)) return options.circularValue || '[Circular]';
  seen.set(value, true);
  if (Array.isArray(value)) {
    const output = [];
    for (const item of value) output.push(clone(item, options, seen, depth + 1));
    return output;
  }
  if (value instanceof Map) {
    return Object.fromEntries(Array.from(value.entries()).map(([key, item]) => [String(key), clone(item, options, seen, depth + 1)]));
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

function redact(value, options = {}, seen = new WeakSet()) {
  if (Array.isArray(value)) return value.map((item) => redact(item, options, seen));
  if (!value || typeof value !== 'object') return value;
  if (seen.has(value)) return '[Circular]';
  seen.add(value);
  const output = {};
  for (const [key, item] of Object.entries(value)) {
    if (BLOCKED_KEYS.has(key)) continue;
    if (SECRET_KEY.test(key)) output[key] = item ? '[redacted]' : item;
    else if (options.redactRecipients !== false && /^(?:to|cc|bcc|recipient|recipients|address|email)$/i.test(key)) {
      output[key] = redactRecipientValue(item);
    } else if (options.redactBodies !== false && /^(?:html|text|markdown|body|content)$/i.test(key)) {
      output[key] = typeof item === 'string' ? `[redacted:${Buffer.byteLength(item)} bytes]` : '[redacted]';
    } else output[key] = redact(item, options, seen);
  }
  return output;
}

function redactRecipientValue(value) {
  if (Array.isArray(value)) return value.map(redactRecipientValue);
  if (value && typeof value === 'object') {
    return { ...value, address: value.address ? maskEmail(value.address) : undefined };
  }
  return typeof value === 'string' ? maskEmail(value) : value;
}

function maskEmail(value) {
  const text = String(value || '');
  const match = text.match(/<?([^\s<>]+@[^\s<>]+)>?/);
  if (!match) return '[redacted]';
  const [local, domain] = match[1].split('@');
  return `${local ? local.slice(0, 1) : '*'}***@${domain || 'redacted'}`;
}

function deepMerge(...sources) {
  const output = {};
  for (const source of sources) {
    if (!isPlainObject(source)) continue;
    for (const [key, value] of Object.entries(source)) {
      if (BLOCKED_KEYS.has(key) || value === undefined) continue;
      if (isPlainObject(value) && isPlainObject(output[key])) output[key] = deepMerge(output[key], value);
      else if (isPlainObject(value)) output[key] = deepMerge({}, value);
      else if (Array.isArray(value)) output[key] = value.slice();
      else output[key] = value;
    }
  }
  return output;
}

function deepGet(target, key, fallback = undefined) {
  if (!target || !key) return fallback;
  let current = target;
  for (const part of String(key).split('.').filter(Boolean)) {
    if (!current || typeof current !== 'object' || !(part in current)) return fallback;
    current = current[part];
  }
  return current === undefined ? fallback : current;
}

function deepSet(target, key, value) {
  const parts = String(key || '').split('.').filter(Boolean);
  if (!parts.length) return target;
  let current = target;
  for (let index = 0; index < parts.length - 1; index += 1) {
    const part = parts[index];
    if (BLOCKED_KEYS.has(part)) throw new TypeError(`Blocked object key: ${part}`);
    if (!isPlainObject(current[part])) current[part] = {};
    current = current[part];
  }
  const finalKey = parts[parts.length - 1];
  if (BLOCKED_KEYS.has(finalKey)) throw new TypeError(`Blocked object key: ${finalKey}`);
  current[finalKey] = value;
  return target;
}

function parseBool(value, fallback = false) {
  if (value === true || value === false) return value;
  if (value == null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (['1', 'true', 'yes', 'y', 'on', 'enabled', 'enable'].includes(normalized)) return true;
  if (['0', 'false', 'no', 'n', 'off', 'disabled', 'disable'].includes(normalized)) return false;
  return fallback;
}

function integer(value, fallback = 0, minimum = Number.MIN_SAFE_INTEGER, maximum = Number.MAX_SAFE_INTEGER) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= minimum && parsed <= maximum ? parsed : fallback;
}

function csv(value, fallback = []) {
  if (value == null || value === '') return [...fallback];
  if (Array.isArray(value)) return value.map(String).map((entry) => entry.trim()).filter(Boolean);
  return String(value).split(',').map((entry) => entry.trim()).filter(Boolean);
}

function parseDuration(value, fallback = 0) {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, Math.trunc(value));
  const text = String(value ?? '').trim().toLowerCase();
  if (!text) return fallback;
  if (/^\d+$/.test(text)) return Number(text);
  const match = text.match(/^(\d+(?:\.\d+)?)\s*(ms|s|m|h|d|w)$/);
  if (!match) return fallback;
  const multipliers = { ms: 1, s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000, w: 604_800_000 };
  return Math.max(0, Math.trunc(Number(match[1]) * multipliers[match[2]]));
}

function words(value) {
  return String(value || '')
    .replace(/\\/g, '/')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[^A-Za-z0-9/]+/g, ' ')
    .split(/[\s/]+/)
    .filter(Boolean);
}

function pascal(value) { return words(value).map((part) => part[0].toUpperCase() + part.slice(1)).join(''); }
function camel(value) { const p = pascal(value); return p ? p[0].toLowerCase() + p.slice(1) : ''; }
function kebab(value) { return words(value).map((part) => part.toLowerCase()).join('-'); }
function snake(value) { return words(value).map((part) => part.toLowerCase()).join('_'); }
function dot(value) { return words(value).map((part) => part.toLowerCase()).join('.'); }
function title(value) { return words(value).map((part) => part[0].toUpperCase() + part.slice(1).toLowerCase()).join(' '); }

function plural(value) {
  const input = String(value || '');
  if (!input) return input;
  if (/(s|x|z|ch|sh)$/i.test(input)) return `${input}es`;
  if (/[^aeiou]y$/i.test(input)) return `${input.slice(0, -1)}ies`;
  return `${input}s`;
}

function singular(value) {
  const input = String(value || '');
  if (/ies$/i.test(input)) return `${input.slice(0, -3)}y`;
  if (/(ches|shes|xes|zes|ses)$/i.test(input)) return input.slice(0, -2);
  if (/s$/i.test(input) && !/ss$/i.test(input)) return input.slice(0, -1);
  return input;
}

function normalizeRelative(value) {
  const normalized = String(value || '').replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/{2,}/g, '/');
  const segments = normalized.split('/').filter(Boolean);
  if (!segments.length || segments.some((segment) => segment === '.' || segment === '..' || BLOCKED_KEYS.has(segment))) {
    throw new MailPathSecurityError(`Unsafe relative path: ${value}`);
  }
  return segments.join('/');
}

function ensureInside(root, candidate, label = 'path') {
  const resolvedRoot = path.resolve(String(root || process.cwd()));
  const resolved = path.resolve(String(candidate));
  if (resolved !== resolvedRoot && !resolved.startsWith(`${resolvedRoot}${path.sep}`)) {
    throw new MailPathSecurityError(`Refusing to resolve ${label} outside configured root.`, {
      details: { root: resolvedRoot, resolved },
    });
  }
  return resolved;
}

async function exists(target) {
  try { await access(target, fsConstants.F_OK); return true; }
  catch { return false; }
}

async function fileExists(target) {
  try { return (await stat(target)).isFile(); }
  catch { return false; }
}

async function directoryExists(target) {
  try { return (await stat(target)).isDirectory(); }
  catch { return false; }
}

async function walk(directory, options = {}, output = []) {
  let entries;
  try { entries = await readdir(directory, { withFileTypes: true }); }
  catch (error) { if (error?.code === 'ENOENT') return output; throw error; }
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue;
    if (options.ignorePrivate !== false && (entry.name.startsWith('.') || entry.name.startsWith('_'))) continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isSymbolicLink() && options.followSymlinks !== true) continue;
    if (entry.isDirectory()) await walk(absolute, options, output);
    else if (entry.isFile() && (!options.extensions || options.extensions.includes(path.extname(entry.name).toLowerCase()))) output.push(absolute);
  }
  return output;
}

async function atomicWrite(target, content, options = {}) {
  const absolute = path.resolve(target);
  await mkdir(path.dirname(absolute), { recursive: true, mode: options.directoryMode || 0o755 });
  const temporary = `${absolute}.${process.pid}.${Date.now()}.${randomBytes(4).toString('hex')}.tmp`;
  await writeFile(temporary, content, { mode: options.mode || 0o644, encoding: options.encoding || 'utf8' });
  await rename(temporary, absolute);
  return absolute;
}

function sha256(value) { return createHash('sha256').update(value).digest('hex'); }

function stable(value, seen = new WeakSet()) {
  if (value == null || typeof value !== 'object') return value;
  if (seen.has(value)) return '[Circular]';
  seen.add(value);
  if (Array.isArray(value)) return value.map((item) => stable(item, seen));
  if (value instanceof Date) return value.toISOString();
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return `[Bytes:${value.byteLength}]`;
  const output = {};
  for (const key of Object.keys(value).sort()) {
    if (BLOCKED_KEYS.has(key)) continue;
    const item = stable(value[key], seen);
    if (item !== undefined) output[key] = item;
  }
  return output;
}

function stableStringify(value, space = 2) { return JSON.stringify(stable(value), null, space); }

function safeJsonParse(value, fallback = null) {
  try { return JSON.parse(String(value)); }
  catch { return fallback; }
}

async function readJsonFile(file, options = {}) {
  const maxBytes = integer(options.maxBytes, 16 * 1024 * 1024, 1);
  const info = await stat(file);
  if (info.size > maxBytes) throw new RangeError(`JSON file exceeds ${maxBytes} bytes: ${file}`);
  return JSON.parse(await readFile(file, 'utf8'));
}

function validateEmail(value) {
  const address = extractAddress(value);
  return !!address && EMAIL_RE.test(address);
}

function extractAddress(value) {
  if (value && typeof value === 'object') return String(value.address || value.email || '').trim();
  const text = String(value || '').trim();
  const match = text.match(/<([^<>]+)>$/);
  return (match ? match[1] : text).trim();
}

function validateUrl(value, options = {}) {
  const text = String(value || '').trim();
  if (!URL_RE.test(text)) return false;
  if (options.httpsOnly === true && /^http:/i.test(text)) return false;
  return true;
}

function byteLength(value) { return Buffer.byteLength(String(value ?? ''), 'utf8'); }

function stripHtml(input) {
  return String(input || '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p\s*>/gi, '\n\n')
    .replace(/<\/div\s*>/gi, '\n')
    .replace(/<\/h[1-6]\s*>/gi, '\n\n')
    .replace(/<li\b[^>]*>/gi, '- ')
    .replace(/<\/li\s*>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function onceAbort(signal) {
  if (!signal) return Promise.resolve(null);
  if (signal.aborted) return Promise.resolve(signal.reason || null);
  return new Promise((resolve) => signal.addEventListener('abort', () => resolve(signal.reason || null), { once: true }));
}

module.exports = {
  BLOCKED_KEYS,
  EMAIL_RE,
  URL_RE,
  isPlainObject,
  object,
  array,
  clone,
  redact,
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
  singular,
  normalizeRelative,
  ensureInside,
  exists,
  fileExists,
  directoryExists,
  walk,
  atomicWrite,
  sha256,
  stable,
  stableStringify,
  safeJsonParse,
  readJsonFile,
  validateEmail,
  extractAddress,
  validateUrl,
  byteLength,
  stripHtml,
  maskEmail,
  onceAbort,
};
