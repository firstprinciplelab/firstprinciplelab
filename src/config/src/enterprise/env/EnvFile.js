'use strict';

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { ConfigError } from '../errors/ConfigError.js';

const KEY_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;
const SECRET_RE = /(^|_)(SECRET|PASSWORD|PASSWD|PASS|PWD|TOKEN|API_KEY|PRIVATE_KEY|CREDENTIAL|AUTHORIZATION|PEPPER|APP_KEY|SIGNING_KEY|SESSION_KEY|PFX|PASSPHRASE|HMAC_KEY|ENCRYPTION_KEY)($|_)/i;
const NON_SECRET_METADATA_RE = /(?:^|_)(?:PASSWORD_(?:FIELD|MIN_LENGTH|MAX_LENGTH)|PASSWORD_RESET_(?:TTL(?:_MINUTES|_SECONDS|_MS)?|FAIL_LOUD)|TOKEN_(?:PREFIX|TTL|FIELD|HASH_FIELD|ENCODING|FORMAT|ALGORITHM|LENGTH|BYTES|COLLECTION)|ENCRYPTION_KEY_ID|TLS_REQUEST_CERT|REQUIRE_AUTHORIZATION_INTEGRATION)$/i;
const WEAK_SECRET_RE = /(change[_-]?me|replace[_-]?me|default[_-]?secret|rawnode[_-]?dev[_-]?secret|super[_-]?secret|test[_-]?secret|example[_-]?secret)/i;

function unescapeDoubleQuoted(value) {
  return value.replace(/\\([nrtbfv0\\"$])/g, (_match, token) => ({
    n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', v: '\v', 0: '\0', '\\': '\\', '"': '"', '$': '$',
  })[token] ?? token);
}

function stripInlineComment(raw) {
  let quote = null;
  let escaped = false;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (escaped) { escaped = false; continue; }
    if (ch === '\\' && quote === '"') { escaped = true; continue; }
    if (quote) {
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if (ch === '#' && (i === 0 || /\s/.test(raw[i - 1]))) return raw.slice(0, i).trimEnd();
  }
  return raw;
}

function parseValue(raw) {
  const trimmed = stripInlineComment(raw.trim());
  if (!trimmed) return '';
  if (trimmed.startsWith('"')) {
    if (!trimmed.endsWith('"') || trimmed.length === 1) return { error: 'Unterminated double-quoted value' };
    return unescapeDoubleQuoted(trimmed.slice(1, -1));
  }
  if (trimmed.startsWith("'")) {
    if (!trimmed.endsWith("'") || trimmed.length === 1) return { error: 'Unterminated single-quoted value' };
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function expandValue(value, lookup, options, stack = []) {
  if (typeof value !== 'string' || options.interpolate !== true) return { value, unresolved: [] };
  const unresolved = [];
  const pattern = /\$\{([A-Za-z_][A-Za-z0-9_]*)(?:(:-|-)([^}]*))?\}/g;
  const expanded = value.replace(pattern, (_whole, name, operator, fallback) => {
    if (stack.includes(name)) {
      throw new ConfigError(`Environment interpolation cycle: ${[...stack, name].join(' -> ')}`, {
        code: 'CONFIG_ENV_INTERPOLATION_CYCLE', stage: 'env', path: name,
      });
    }
    let next = lookup(name, [...stack, name]);
    const missing = next === undefined;
    const empty = next === '';
    if (operator === ':-' && (missing || empty)) next = fallback || '';
    else if (operator === '-' && missing) next = fallback || '';
    if (next === undefined) {
      unresolved.push(name);
      return options.preserveUnresolved === true ? _whole : '';
    }
    return String(next);
  });
  return { value: expanded, unresolved };
}

export function parseEnvText(text, options = {}) {
  const opts = {
    interpolate: options.interpolate === true,
    preserveUnresolved: options.preserveUnresolved === true,
    duplicatePolicy: options.duplicatePolicy || 'last-wins',
    maxLines: Math.max(1, Number(options.maxLines) || 100_000),
    maxKeyBytes: Math.max(32, Number(options.maxKeyBytes) || 1024),
    maxValueBytes: Math.max(1024, Number(options.maxValueBytes) || 8 * 1024 * 1024),
    source: options.source || '(env)',
    baseEnv: options.baseEnv || process.env,
  };

  const lines = String(text || '').split(/\r?\n/);
  if (lines.length > opts.maxLines) {
    throw new ConfigError(`Environment file exceeds ${opts.maxLines} lines`, { code: 'CONFIG_ENV_TOO_MANY_LINES', stage: 'env', source: opts.source });
  }

  const raw = Object.create(null);
  const parsed = Object.create(null);
  const positions = new Map();
  const diagnostics = [];
  const duplicates = [];

  for (let index = 0; index < lines.length; index += 1) {
    let line = lines[index].trim();
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('export ')) line = line.slice(7).trimStart();
    const equal = line.indexOf('=');
    if (equal === -1) {
      diagnostics.push({ level: 'warning', code: 'CONFIG_ENV_MISSING_EQUALS', source: opts.source, position: index + 1 });
      continue;
    }
    const key = line.slice(0, equal).trim();
    if (!KEY_RE.test(key)) {
      diagnostics.push({ level: 'error', code: 'CONFIG_ENV_INVALID_KEY', key, source: opts.source, position: index + 1 });
      continue;
    }
    if (Buffer.byteLength(key) > opts.maxKeyBytes) {
      diagnostics.push({ level: 'error', code: 'CONFIG_ENV_KEY_TOO_LARGE', key, source: opts.source, position: index + 1 });
      continue;
    }
    const value = parseValue(line.slice(equal + 1));
    if (value && typeof value === 'object' && value.error) {
      diagnostics.push({ level: 'error', code: 'CONFIG_ENV_QUOTE_ERROR', key, message: value.error, source: opts.source, position: index + 1 });
      continue;
    }
    if (Buffer.byteLength(value) > opts.maxValueBytes) {
      diagnostics.push({ level: 'error', code: 'CONFIG_ENV_VALUE_TOO_LARGE', key, source: opts.source, position: index + 1 });
      continue;
    }
    if (Object.prototype.hasOwnProperty.call(raw, key)) {
      const duplicate = { key, previousPosition: positions.get(key), position: index + 1, source: opts.source };
      duplicates.push(duplicate);
      const level = opts.duplicatePolicy === 'reject' ? 'error' : 'warning';
      diagnostics.push({ level, code: 'CONFIG_ENV_DUPLICATE_KEY', ...duplicate });
      if (opts.duplicatePolicy === 'first-wins') continue;
    }
    raw[key] = value;
    positions.set(key, index + 1);
  }

  const resolving = new Set();
  const resolved = new Map();
  const resolveKey = (key, stack = []) => {
    if (resolved.has(key)) return resolved.get(key);
    if (resolving.has(key)) {
      throw new ConfigError(`Environment interpolation cycle: ${[...stack, key].join(' -> ')}`, {
        code: 'CONFIG_ENV_INTERPOLATION_CYCLE', stage: 'env', path: key, source: opts.source,
      });
    }
    const sourceValue = Object.prototype.hasOwnProperty.call(raw, key) ? raw[key] : opts.baseEnv[key];
    if (sourceValue === undefined) return undefined;
    resolving.add(key);
    const result = expandValue(sourceValue, (name, nextStack) => resolveKey(name, nextStack), opts, stack);
    resolving.delete(key);
    resolved.set(key, result.value);
    for (const name of result.unresolved) {
      diagnostics.push({ level: 'warning', code: 'CONFIG_ENV_UNRESOLVED_REFERENCE', key, reference: name, source: opts.source });
    }
    return result.value;
  };

  for (const key of Object.keys(raw)) parsed[key] = resolveKey(key, [key]);

  if (opts.duplicatePolicy === 'reject' && duplicates.length) {
    const error = new ConfigError('Environment file contains duplicate keys', {
      code: 'CONFIG_ENV_DUPLICATES_REJECTED', stage: 'env', source: opts.source, details: { duplicates },
    });
    error.diagnostics = diagnostics;
    throw error;
  }

  return { parsed, raw, diagnostics, duplicates, positions };
}

export async function loadEnvironmentFiles(files, options = {}) {
  const output = Object.create(null);
  const diagnostics = [];
  const loadedFiles = [];
  const missingFiles = [];
  const seen = new Map();

  for (const entry of files || []) {
    const file = path.resolve(String(entry));
    let text;
    try { text = await readFile(file, 'utf8'); }
    catch (error) {
      if (error?.code === 'ENOENT') { missingFiles.push(file); continue; }
      throw new ConfigError(`Failed to read environment file: ${file}`, { code: 'CONFIG_ENV_READ_FAILED', stage: 'env', source: file, cause: error });
    }
    const result = parseEnvText(text, { ...options, source: file, baseEnv: { ...process.env, ...output } });
    for (const [key, value] of Object.entries(result.parsed)) {
      if (seen.has(key)) diagnostics.push({ level: options.duplicatePolicy === 'reject' ? 'error' : 'warning', code: 'CONFIG_ENV_CROSS_FILE_DUPLICATE', key, previousSource: seen.get(key), source: file });
      if (options.duplicatePolicy === 'first-wins' && seen.has(key)) continue;
      output[key] = value;
      seen.set(key, file);
    }
    diagnostics.push(...result.diagnostics);
    loadedFiles.push(file);
  }

  if (options.duplicatePolicy === 'reject' && diagnostics.some((entry) => entry.code.includes('DUPLICATE'))) {
    throw new ConfigError('Environment cascade contains duplicate keys', { code: 'CONFIG_ENV_CASCADE_DUPLICATES_REJECTED', stage: 'env', details: { diagnostics } });
  }

  if (options.apply !== false) {
    for (const [key, value] of Object.entries(output)) {
      if (options.override === true || process.env[key] === undefined) process.env[key] = value;
    }
  }

  return { parsed: output, diagnostics, loadedFiles, missingFiles };
}

export function classifyEnvKey(key) {
  const normalized = String(key || '').trim();
  if (!normalized || NON_SECRET_METADATA_RE.test(normalized)) return 'plain';
  return SECRET_RE.test(normalized) ? 'secret' : 'plain';
}

export function maskEnvMap(map) {
  const output = Object.create(null);
  for (const [key, value] of Object.entries(map || {})) output[key] = classifyEnvKey(key) === 'secret' ? '[redacted]' : value;
  return output;
}

export function auditEnvText(text, options = {}) {
  const result = parseEnvText(text, { ...options, interpolate: options.interpolate !== false, preserveUnresolved: true, duplicatePolicy: options.duplicatePolicy || 'last-wins' });
  const weakSecrets = [];
  const emptySecrets = [];
  for (const [key, value] of Object.entries(result.parsed)) {
    if (classifyEnvKey(key) !== 'secret') continue;
    if (value === '') emptySecrets.push(key);
    else if (WEAK_SECRET_RE.test(String(value))) weakSecrets.push(key);
  }
  return {
    ok: !result.diagnostics.some((entry) => entry.level === 'error'),
    assignmentCount: Object.keys(result.raw).length,
    uniqueKeyCount: Object.keys(result.parsed).length,
    duplicates: result.duplicates.map(({ key, previousPosition, position }) => ({ key, previousPosition, position })),
    weakSecrets,
    emptySecrets,
    unresolvedReferences: result.diagnostics.filter((entry) => entry.code === 'CONFIG_ENV_UNRESOLVED_REFERENCE').map(({ key, reference }) => ({ key, reference })),
    diagnostics: result.diagnostics,
  };
}

export default { parseEnvText, loadEnvironmentFiles, auditEnvText, classifyEnvKey, maskEnvMap };
