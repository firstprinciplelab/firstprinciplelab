'use strict';

import { BLOCKED_KEYS, SECRET_KEY_RE, stableValue } from '../support/index.js';
import { EnvironmentStudioValidationError } from '../errors/EnvironmentStudioError.js';

const TYPES = new Set(['string', 'boolean', 'integer', 'number', 'duration', 'bytes', 'url', 'email', 'csv', 'json', 'path', 'enum']);
const LIFECYCLES = new Set(['bootstrap', 'restart', 'reloadable', 'rotatable', 'diagnostic']);
const CLASSIFICATIONS = new Set(['public', 'internal', 'personal', 'sensitive', 'secret', 'credential', 'regulated']);
const SOURCES = new Set(['bootstrap', 'fragment', 'environment', 'local', 'environment-local', 'secret', 'process', 'secret-provider']);
const KEY_RE = /^[A-Z][A-Z0-9_]*$/;

function list(value) {
  return Object.freeze([...new Set((Array.isArray(value) ? value : value == null ? [] : [value]).map(String).map((x) => x.trim()).filter(Boolean))]);
}

function strictInteger(value) {
  const source = String(value ?? '').trim();
  if (!/^[+-]?\d+$/.test(source)) return null;
  const parsed = Number(source);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

function parseDuration(value) {
  if (Number.isFinite(value)) return Math.max(0, Number(value));
  const match = String(value ?? '').trim().match(/^(\d+(?:\.\d+)?)(ms|s|m|h|d)?$/i);
  if (!match) return null;
  const unit = (match[2] || 'ms').toLowerCase();
  return Number(match[1]) * ({ ms: 1, s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000 }[unit]);
}

function parseBytes(value) {
  if (Number.isSafeInteger(value) && value >= 0) return value;
  const match = String(value ?? '').trim().match(/^(\d+(?:\.\d+)?)(b|kb|kib|mb|mib|gb|gib)?$/i);
  if (!match) return null;
  const unit = (match[2] || 'b').toLowerCase();
  const multiplier = { b: 1, kb: 1024, kib: 1024, mb: 1024 ** 2, mib: 1024 ** 2, gb: 1024 ** 3, gib: 1024 ** 3 }[unit];
  return Math.floor(Number(match[1]) * multiplier);
}

function parseBoolean(value) {
  if (typeof value === 'boolean') return value;
  const normalized = String(value ?? '').trim().toLowerCase();
  if (['1', 'true', 'yes', 'on', 'enabled'].includes(normalized)) return true;
  if (['0', 'false', 'no', 'off', 'disabled'].includes(normalized)) return false;
  return null;
}

export class EnvironmentVariableContract {
  constructor(key, input = {}) {
    if (!KEY_RE.test(String(key))) throw new EnvironmentStudioValidationError(`Invalid environment key [${key}].`);
    if (BLOCKED_KEYS.has(key)) throw new EnvironmentStudioValidationError(`Unsafe environment key [${key}].`);
    const rule = typeof input === 'string' ? { type: input } : { ...(input || {}) };
    const type = String(rule.type || 'string');
    const lifecycle = String(rule.lifecycle || 'restart');
    const classification = String(rule.classification || (rule.secret === true || SECRET_KEY_RE.test(key) ? 'secret' : 'internal'));
    if (!TYPES.has(type)) throw new EnvironmentStudioValidationError(`Unsupported type [${type}] for [${key}].`);
    if (!LIFECYCLES.has(lifecycle)) throw new EnvironmentStudioValidationError(`Unsupported lifecycle [${lifecycle}] for [${key}].`);
    if (!CLASSIFICATIONS.has(classification)) throw new EnvironmentStudioValidationError(`Unsupported classification [${classification}] for [${key}].`);
    const allowedSources = list(rule.allowedSources);
    for (const source of allowedSources) if (!SOURCES.has(source)) throw new EnvironmentStudioValidationError(`Unsupported source role [${source}] for [${key}].`);
    const secret = ['secret', 'credential', 'regulated'].includes(classification);
    if (secret && Object.hasOwn(rule, 'default') && rule.default != null && rule.default !== '') {
      throw new EnvironmentStudioValidationError(`Secret variable [${key}] cannot declare a non-empty source-code default.`);
    }
    this.key = String(key);
    this.type = type;
    this.lifecycle = lifecycle;
    this.classification = classification;
    this.required = rule.required === true;
    this.requiredIn = list(rule.requiredIn);
    this.allowedSources = allowedSources;
    this.default = Object.hasOwn(rule, 'default') ? stableValue(rule.default) : undefined;
    this.enum = list(rule.enum);
    this.aliases = list(rule.aliases);
    this.conflicts = list(rule.conflicts);
    this.deprecated = rule.deprecated || false;
    this.replacement = rule.replacement ? String(rule.replacement) : null;
    this.maxBytes = Math.max(1, strictInteger(rule.maxBytes) ?? 65_536);
    this.description = String(rule.description || '');
    this.example = secret ? null : rule.example ?? null;
    this.validateValue = typeof rule.validate === 'function' ? rule.validate : null;
    Object.freeze(this);
  }

  parse(value) {
    if (value == null || value === '') {
      if (this.required) throw new EnvironmentStudioValidationError(`[${this.key}] is required.`);
      return value;
    }
    if (Buffer.byteLength(String(value)) > this.maxBytes) throw new EnvironmentStudioValidationError(`[${this.key}] exceeds ${this.maxBytes} bytes.`);
    let parsed;
    switch (this.type) {
      case 'boolean': parsed = parseBoolean(value); break;
      case 'integer': parsed = strictInteger(value); break;
      case 'number': parsed = Number(value); if (!Number.isFinite(parsed)) parsed = null; break;
      case 'duration': parsed = parseDuration(value); break;
      case 'bytes': parsed = parseBytes(value); break;
      case 'csv': parsed = String(value).split(',').map((x) => x.trim()).filter(Boolean); break;
      case 'json': try { parsed = JSON.parse(String(value)); } catch { parsed = null; } break;
      case 'url': try { parsed = new URL(String(value)).toString(); } catch { parsed = null; } break;
      case 'email': parsed = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value)) ? String(value) : null; break;
      default: parsed = String(value);
    }
    if (parsed == null) throw new EnvironmentStudioValidationError(`[${this.key}] is not a valid ${this.type}.`);
    if (this.type === 'enum' && this.enum.length && !this.enum.includes(String(parsed))) throw new EnvironmentStudioValidationError(`[${this.key}] is not an allowed value.`);
    const custom = this.validateValue?.(parsed);
    if (custom !== undefined && custom !== true) throw new EnvironmentStudioValidationError(typeof custom === 'string' ? custom : `[${this.key}] failed validation.`);
    return parsed;
  }

  toJSON() {
    return {
      key: this.key,
      type: this.type,
      lifecycle: this.lifecycle,
      classification: this.classification,
      required: this.required,
      requiredIn: [...this.requiredIn],
      allowedSources: [...this.allowedSources],
      hasDefault: this.default !== undefined,
      default: ['secret', 'credential', 'regulated'].includes(this.classification) ? undefined : this.default,
      enum: [...this.enum],
      aliases: [...this.aliases],
      conflicts: [...this.conflicts],
      deprecated: this.deprecated,
      replacement: this.replacement,
      maxBytes: this.maxBytes,
      description: this.description,
      example: this.example,
    };
  }
}

export default EnvironmentVariableContract;
