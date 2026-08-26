'use strict';

import { readFile } from 'node:fs/promises';
import {
  parseEnvText as parseEnvironmentText,
  classifyEnvKey,
} from './EnvFile.js';

const ASSIGNMENT = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/;
const BOOL = /^(?:true|false|yes|no|on|off|enabled|disabled|1|0)$/i;
const INTEGER = /^[-+]?\d+$/;
const NUMBER = /^[-+]?(?:\d+\.\d+|\d+(?:\.\d+)?e[-+]?\d+)$/i;
const DURATION = /^\d+(?:\.\d+)?(?:ms|s|m|h|d|w)$/i;
const BYTES = /^\d+(?:\.\d+)?(?:b|kb|mb|gb|tb|kib|mib|gib|tib)$/i;
const WEAK_SECRET = /(?:change[_-]?me|replace[_-]?me|default[_-]?secret|rawnode[_-]?dev[_-]?secret|super[_-]?secret|test[_-]?secret|example[_-]?secret|development[_-]?secret|password|123456)/i;
const REFERENCE = /\$\{([A-Za-z_][A-Za-z0-9_]*)(?:(?::-|-)[^}]*)?\}/g;
const PRODUCTION_REQUIRED = /^(?:APP_KEY|RAWNODE_APP_KEY|SESSION_SECRET|JWT_SECRET|HASH_PEPPER|AUTH_PASSWORD_PEPPER|RAWNODE_CONFIG_PATCH_HMAC_KEY|RAWNODE_CONFIG_LKG_HMAC_KEY)$/;

function unquote(value) {
  const raw = String(value ?? '').trim();
  if (raw.length >= 2 && ((raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'")))) {
    return raw.slice(1, -1);
  }
  return raw;
}

function withoutInlineComment(value) {
  const raw = String(value ?? '');
  let quote = null;
  let escaped = false;
  for (let index = 0; index < raw.length; index += 1) {
    const char = raw[index];
    if (escaped) { escaped = false; continue; }
    if (char === '\\' && quote === '"') { escaped = true; continue; }
    if (quote) { if (char === quote) quote = null; continue; }
    if (char === '"' || char === "'") { quote = char; continue; }
    if (char === '#' && (index === 0 || /\s/.test(raw[index - 1]))) return raw.slice(0, index).trimEnd();
  }
  return raw;
}

function cleanValue(rawValue) {
  return unquote(withoutInlineComment(rawValue).trim());
}

function inferType(rawValue) {
  const raw = cleanValue(rawValue);
  if (BOOL.test(raw)) return 'boolean';
  if (DURATION.test(raw)) return 'duration';
  if (BYTES.test(raw)) return 'bytes';
  if (INTEGER.test(raw)) return 'integer';
  if (NUMBER.test(raw)) return 'number';
  if (/^https?:\/\//i.test(raw)) return 'url';
  if (raw.includes(',') && !raw.includes('${')) return 'csv';
  return 'string';
}

function sectionName(comment) {
  const trimmed = String(comment || '').replace(/^\s*#+\s*/, '').trim();
  if (!trimmed || /^[-=]{3,}$/.test(trimmed)) return null;
  return trimmed.length <= 120 ? trimmed : null;
}

function severityRank(level) {
  return level === 'error' ? 3 : level === 'warning' ? 2 : level === 'info' ? 1 : 0;
}

function fingerprintShape(value) {
  const raw = String(value || '');
  if (!raw) return 'empty';
  if (/^\$\{[^}]+\}$/.test(raw)) return 'reference';
  if (/^base64:/i.test(raw)) return 'base64-prefixed';
  if (/^[A-Fa-f0-9]{32,}$/.test(raw)) return 'hex';
  if (/^[A-Za-z0-9_-]{32,}$/.test(raw)) return 'url-safe';
  if (/^[A-Za-z0-9+/]{32,}={0,2}$/.test(raw)) return 'base64';
  if (/-----BEGIN [A-Z ]+-----/.test(raw)) return 'pem';
  return 'text';
}

function booleanValue(value) {
  const normalized = String(value ?? '').trim().toLowerCase();
  if (['true', '1', 'yes', 'on', 'enabled'].includes(normalized)) return true;
  if (['false', '0', 'no', 'off', 'disabled'].includes(normalized)) return false;
  return undefined;
}

/**
 * Parse an environment document without exposing any values in the returned
 * metadata. Raw values are retained only in a non-enumerable internal slot so
 * audit rules and sanitization can operate safely.
 */
export function parseEnvText(text) {
  const entries = [];
  const comments = [];
  const malformed = [];
  const sections = [];
  const lines = String(text || '').split(/\r?\n/);
  let currentSection = null;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('#')) {
      comments.push({ line: index + 1, text: line });
      const candidate = sectionName(trimmed);
      if (candidate && !candidate.startsWith('Generate') && !candidate.startsWith('Production deployment')) {
        currentSection = candidate;
        sections.push({ line: index + 1, name: candidate });
      }
      continue;
    }

    const match = line.match(ASSIGNMENT);
    if (!match) {
      malformed.push({ line: index + 1, reason: 'missing or invalid KEY=VALUE assignment' });
      continue;
    }

    const key = match[1];
    const rawValue = match[2];
    const value = cleanValue(rawValue);
    const references = Array.from(value.matchAll(REFERENCE), (item) => item[1]);
    const sensitive = classifyEnvKey(key) === 'secret';
    const entry = {
      key,
      line: index + 1,
      section: currentSection,
      type: inferType(rawValue),
      sensitive,
      interpolated: references.length > 0,
      references: Object.freeze(references),
      empty: value === '',
      literal: value !== '' && references.length === 0,
      shape: sensitive ? fingerprintShape(value) : undefined,
      byteLength: Buffer.byteLength(value),
    };
    Object.defineProperty(entry, '_value', { value, enumerable: false });
    entries.push(Object.freeze(entry));
  }

  return {
    entries: Object.freeze(entries),
    comments: Object.freeze(comments),
    malformed: Object.freeze(malformed),
    sections: Object.freeze(sections),
    lineCount: lines.length,
  };
}

export function auditEnvText(text, options = {}) {
  const parsed = parseEnvText(text);
  const byKey = new Map();
  for (const entry of parsed.entries) {
    const list = byKey.get(entry.key) || [];
    list.push(entry);
    byKey.set(entry.key, list);
  }

  const duplicates = Array.from(byKey.entries())
    .filter(([, list]) => list.length > 1)
    .map(([key, list]) => Object.freeze({ key, lines: Object.freeze(list.map((entry) => entry.line)), count: list.length }));

  const finalEntries = Array.from(byKey.values(), (list) => list.at(-1));
  const effective = Object.fromEntries(finalEntries.map((entry) => [entry.key, entry._value]));
  const environment = String(effective.APP_ENV || effective.NODE_ENV || '').toLowerCase();
  const production = options.production === true || environment === 'production';
  const definedKeys = new Set(byKey.keys());
  const unresolvedReferences = [];
  for (const entry of finalEntries) {
    for (const reference of entry.references) {
      if (!definedKeys.has(reference) && process.env[reference] === undefined) {
        unresolvedReferences.push(Object.freeze({ key: entry.key, reference, line: entry.line }));
      }
    }
  }

  const diagnostics = [];
  const add = (level, code, message, details = {}) => diagnostics.push(Object.freeze({ level, code, message, ...details }));

  for (const duplicate of duplicates) {
    add(
      options.duplicatePolicy === 'reject' ? 'error' : 'warning',
      'ENV_DUPLICATE_KEY',
      'Later assignments override earlier assignments.',
      { key: duplicate.key, lines: duplicate.lines },
    );
  }

  for (const item of parsed.malformed) add('error', 'ENV_MALFORMED_ASSIGNMENT', item.reason, item);
  for (const item of unresolvedReferences) add('warning', 'ENV_UNRESOLVED_REFERENCE', 'Referenced environment key is not defined in the file or current process.', item);

  for (const entry of finalEntries) {
    if (entry.sensitive && entry.empty) {
      add('warning', 'ENV_EMPTY_SECRET', 'Secret-like key is empty.', { key: entry.key, line: entry.line });
    }

    if (entry.sensitive && entry.literal && WEAK_SECRET.test(entry._value)) {
      add('error', 'ENV_WEAK_SECRET', 'Secret-like key appears to contain a development placeholder or weak value.', { key: entry.key, line: entry.line, shape: entry.shape });
    }

    if (entry.sensitive && entry.literal && production) {
      add('warning', 'ENV_SECRET_LITERAL', 'Production secrets should be injected by a secret provider rather than stored as literals.', { key: entry.key, line: entry.line, shape: entry.shape });
    }

    if (entry.sensitive && entry.literal && options.assumeShared === true) {
      add('error', 'ENV_SHARED_SECRET_ROTATION_REQUIRED', 'This secret was present in a shared environment file and should be rotated.', { key: entry.key, line: entry.line, shape: entry.shape });
    }

    if (PRODUCTION_REQUIRED.test(entry.key) && entry.empty && production) {
      add('error', 'ENV_PRODUCTION_SECRET_REQUIRED', 'Required production secret is empty.', { key: entry.key, line: entry.line });
    }
  }

  if (production) {
    if (booleanValue(effective.APP_DEBUG) === true) add('error', 'ENV_PRODUCTION_DEBUG_ENABLED', 'APP_DEBUG must be disabled in production.', { key: 'APP_DEBUG' });
    for (const key of ['APP_URL', 'RAWNODE_APP_URL', 'PUBLIC_SITE_URL', 'API_URL']) {
      if (effective[key] && /^http:\/\//i.test(effective[key]) && !/^http:\/\/(?:localhost|127\.0\.0\.1)(?::|\/|$)/i.test(effective[key])) {
        add('warning', 'ENV_PRODUCTION_INSECURE_URL', 'Production public URLs should use HTTPS.', { key });
      }
    }
    if (booleanValue(effective.RAWNODE_CONFIG_PATCH_REQUIRE_SIGNATURE) === false) add('error', 'ENV_PATCH_SIGNATURE_DISABLED', 'Signed runtime configuration patches should be required in production.', { key: 'RAWNODE_CONFIG_PATCH_REQUIRE_SIGNATURE' });
    if (booleanValue(effective.RAWNODE_CONFIG_LKG_REQUIRE_SIGNATURE) === false) add('error', 'ENV_LKG_SIGNATURE_DISABLED', 'Last-known-good artifacts should require signatures in production.', { key: 'RAWNODE_CONFIG_LKG_REQUIRE_SIGNATURE' });
  }

  diagnostics.sort((left, right) => severityRank(right.level) - severityRank(left.level) || String(left.code).localeCompare(String(right.code)) || Number(left.line || 0) - Number(right.line || 0));

  const counts = Object.freeze({
    errors: diagnostics.filter((item) => item.level === 'error').length,
    warnings: diagnostics.filter((item) => item.level === 'warning').length,
    info: diagnostics.filter((item) => item.level === 'info').length,
  });

  return Object.freeze({
    schemaVersion: 2,
    source: options.source || '(env)',
    generatedAt: new Date().toISOString(),
    environment: environment || undefined,
    production,
    lineCount: parsed.lineCount,
    assignments: parsed.entries.length,
    uniqueKeys: byKey.size,
    duplicateCount: duplicates.length,
    duplicates: Object.freeze(duplicates),
    malformed: parsed.malformed,
    unresolvedReferences: Object.freeze(unresolvedReferences),
    sensitiveKeyCount: finalEntries.filter((entry) => entry.sensitive).length,
    literalSecretCount: finalEntries.filter((entry) => entry.sensitive && entry.literal).length,
    emptySecretCount: finalEntries.filter((entry) => entry.sensitive && entry.empty).length,
    interpolatedKeyCount: finalEntries.filter((entry) => entry.interpolated).length,
    counts,
    ok: counts.errors === 0,
    diagnostics: Object.freeze(diagnostics),
    keys: Object.freeze(finalEntries.map((entry) => Object.freeze({
      key: entry.key,
      line: entry.line,
      section: entry.section,
      type: entry.type,
      sensitive: entry.sensitive,
      interpolated: entry.interpolated,
      references: entry.references,
      empty: entry.empty,
      literal: entry.literal,
      shape: entry.shape,
      byteLength: entry.byteLength,
      productionRequired: PRODUCTION_REQUIRED.test(entry.key),
    }))),
  });
}

export async function auditEnvFile(file, options = {}) {
  return auditEnvText(await readFile(file, 'utf8'), { ...options, source: options.source || file });
}

export function schemaFromEnvAudit(audit, options = {}) {
  const properties = Object.create(null);
  const required = [];
  for (const entry of audit.keys || []) {
    const definition = {
      type: entry.type,
      sensitive: entry.sensitive === true,
      required: options.required === true || (options.production === true && entry.productionRequired === true),
      allowEmpty: entry.sensitive ? options.allowEmptySecrets === true : true,
      description: `${entry.section ? `${entry.section}: ` : ''}Environment variable ${entry.key}`,
    };
    if (entry.type === 'url') definition.format = 'url';
    if (entry.type === 'duration') definition.format = 'duration';
    if (entry.type === 'bytes') definition.format = 'bytes';
    if (entry.type === 'csv') definition.items = { type: 'string' };
    if (entry.references?.length) definition.references = [...entry.references];
    properties[entry.key] = definition;
    if (definition.required) required.push(entry.key);
  }

  return Object.freeze({
    schemaVersion: 1,
    type: 'object',
    unknownKeys: options.unknownKeys || 'warn',
    required: Object.freeze(required),
    properties: Object.freeze(properties),
  });
}

export function sanitizeEnvText(text, options = {}) {
  const secretPlaceholder = options.secretPlaceholder ?? '<inject-securely>';
  const valuePlaceholder = options.valuePlaceholder ?? '<configure-for-environment>';
  const redactAllLiterals = options.redactAllLiterals === true;
  const preserveSecretReferences = options.preserveSecretReferences !== false;
  const preserveEmptySecrets = options.preserveEmptySecrets !== false;
  const dedupe = options.dedupe === true;
  const lines = String(text || '').split(/\r?\n/);
  const lastAssignment = new Map();
  const secretLiterals = new Set();

  for (let index = 0; index < lines.length; index += 1) {
    const match = lines[index].match(ASSIGNMENT);
    if (!match) continue;
    const key = match[1];
    const value = cleanValue(match[2]);
    const sensitive = classifyEnvKey(key) === 'secret';
    if (dedupe) lastAssignment.set(key, index);
    if (sensitive && value && !value.includes('${') && value.length >= 8) secretLiterals.add(value);
  }

  const literals = [...secretLiterals].sort((left, right) => right.length - left.length);
  const scrubLiteralLeaks = (line) => {
    let output = line;
    for (const literal of literals) {
      if (output.includes(literal)) output = output.split(literal).join(secretPlaceholder);
    }
    return output;
  };

  return lines.map((line, index) => {
    const match = line.match(ASSIGNMENT);
    if (!match) {
      const commented = line.match(/^(\s*#\s*)(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
      if (commented && classifyEnvKey(commented[2]) === 'secret') {
        const value = cleanValue(commented[3]);
        if (preserveEmptySecrets && value === '') return `${commented[1]}${commented[2]}=`;
        if (preserveSecretReferences && /^\$\{[A-Za-z_][A-Za-z0-9_]*(?:(?::-|-)[^}]*)?\}$/.test(value)) {
          return `${commented[1]}${commented[2]}=${value}`;
        }
        return `${commented[1]}${commented[2]}=${secretPlaceholder}`;
      }
      return scrubLiteralLeaks(line);
    }

    const key = match[1];
    if (dedupe && lastAssignment.get(key) !== index) {
      return `# [rawnode-config] duplicate ${key} removed; the effective assignment appears later.`;
    }

    const raw = match[2];
    const value = cleanValue(raw);
    const sensitive = classifyEnvKey(key) === 'secret';
    if (sensitive && preserveEmptySecrets && value === '') return line;
    if (sensitive && preserveSecretReferences && /^\$\{[A-Za-z_][A-Za-z0-9_]*(?:(?::-|-)[^}]*)?\}$/.test(value)) return line;
    if (!sensitive && !(redactAllLiterals && value && !value.includes('${'))) return scrubLiteralLeaks(line);
    const prefix = line.slice(0, line.indexOf('='));
    const replacement = sensitive ? secretPlaceholder : valuePlaceholder;
    return `${prefix}=${replacement}`;
  }).join('\n');
}

/**
 * Produce a stable, shareable environment template. Secret-like assignments
 * are sanitized first, then earlier duplicate definitions are removed or
 * replaced with value-free comments so last-wins behavior is unambiguous.
 */
export function canonicalizeEnvText(text, options = {}) {
  const duplicateMode = options.duplicateMode === 'drop' ? 'drop' : 'comment';
  const sanitized = sanitizeEnvText(text, options);
  const lines = sanitized.split(/\r?\n/);
  const lastAssignment = new Map();

  for (let index = 0; index < lines.length; index += 1) {
    const match = lines[index].match(ASSIGNMENT);
    if (match) lastAssignment.set(match[1], index);
  }

  const output = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const match = line.match(ASSIGNMENT);
    if (match && lastAssignment.get(match[1]) !== index) {
      if (duplicateMode === 'comment') {
        output.push(`# [rawnode-config] Earlier duplicate removed; effective assignment appears later: ${match[1]}`);
      }
      continue;
    }
    output.push(line);
  }

  const append = typeof options.append === 'string' ? options.append.trim() : '';
  if (append) {
    while (output.length && output.at(-1) === '') output.pop();
    output.push('', append, '');
  }
  return output.join('\n');
}

/**
 * Validate the parser used by the runtime against the audit parser. This is a
 * useful doctor check and intentionally returns counts only, never values.
 */
export function compareEnvParsers(text) {
  const audited = parseEnvText(text);
  const runtime = parseEnvironmentText(text, { interpolate: false, preserveUnresolved: true });
  const auditKeys = new Set(audited.entries.map((entry) => entry.key));
  const runtimeKeys = new Set(Object.keys(runtime.raw));
  return Object.freeze({
    ok: auditKeys.size === runtimeKeys.size && [...auditKeys].every((key) => runtimeKeys.has(key)),
    auditKeyCount: auditKeys.size,
    runtimeKeyCount: runtimeKeys.size,
    missingFromRuntime: Object.freeze([...auditKeys].filter((key) => !runtimeKeys.has(key))),
    missingFromAudit: Object.freeze([...runtimeKeys].filter((key) => !auditKeys.has(key))),
  });
}

export default auditEnvText;
