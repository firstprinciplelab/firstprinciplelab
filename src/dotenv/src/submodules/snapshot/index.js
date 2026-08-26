"use strict";

import crypto from "node:crypto";
import { classifyKey, maskConfig } from "../redact/index.js";

const BOOL_TRUE = new Set(["1", "true", "yes", "y", "on", "enabled"]);
const BOOL_FALSE = new Set(["0", "false", "no", "n", "off", "disabled"]);

function nowIso() {
  return new Date().toISOString();
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function normalizeEnvName(value) {
  return String(value || process.env.APP_ENV || process.env.NODE_ENV || "development").trim() || "development";
}

function clonePlain(input) {
  const out = Object.create(null);
  for (const key of Object.keys(input || {})) {
    const value = input[key];
    out[key] = value == null ? value : String(value);
  }
  return out;
}

function stableStringify(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(",")}}`;
}

function checksumOf(value) {
  return `sha256:${crypto.createHash("sha256").update(stableStringify(value)).digest("hex")}`;
}

function deepFreeze(obj) {
  if (!obj || typeof obj !== "object" || Object.isFrozen(obj)) return obj;
  Object.freeze(obj);
  for (const key of Object.keys(obj)) deepFreeze(obj[key]);
  return obj;
}

function cloneMetadata(input) {
  if (Array.isArray(input)) return input.map(cloneMetadata);
  if (!isPlainObject(input)) return input;
  const output = {};
  for (const [key, value] of Object.entries(input)) {
    // Provenance must never carry environment values.
    if (key === "value" || key === "rawValue" || key === "previousValue" || key === "nextValue") continue;
    output[key] = cloneMetadata(value);
  }
  return output;
}

function parseDuration(value) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const s = String(value ?? "").trim().toLowerCase();
  if (!s) return undefined;
  if (/^-?\d+$/.test(s)) return Number(s);
  const m = s.match(/^(\d+(?:\.\d+)?)(ms|s|m|h|d)$/);
  if (!m) return undefined;
  const n = Number(m[1]);
  const unit = m[2];
  const mult = unit === "ms" ? 1 : unit === "s" ? 1000 : unit === "m" ? 60_000 : unit === "h" ? 3_600_000 : 86_400_000;
  return Math.floor(n * mult);
}

function parseBytes(value) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const s = String(value ?? "").trim().toLowerCase();
  if (!s) return undefined;
  if (/^-?\d+$/.test(s)) return Number(s);
  const m = s.match(/^(\d+(?:\.\d+)?)(b|kb|k|mb|m|gb|g)$/);
  if (!m) return undefined;
  const n = Number(m[1]);
  const unit = m[2];
  const mult = unit === "b" ? 1 : (unit === "kb" || unit === "k") ? 1024 : (unit === "mb" || unit === "m") ? 1024 ** 2 : 1024 ** 3;
  return Math.floor(n * mult);
}

function coerceTyped(map, schema) {
  if (!schema || !isPlainObject(schema)) return Object.freeze({});
  const spec = isPlainObject(schema.rules) ? schema.rules : schema;
  const typed = Object.create(null);

  for (const [key, rule] of Object.entries(spec)) {
    if (!isPlainObject(rule)) continue;
    let value = map[key];
    if ((value === undefined || value === "") && Object.prototype.hasOwnProperty.call(rule, "default")) value = rule.default;
    if (value === undefined || value === "") continue;

    const type = String(rule.type || "string").toLowerCase();
    if (type === "int" || type === "integer" || type === "port") typed[key] = Number.parseInt(value, 10);
    else if (type === "float" || type === "number") typed[key] = Number(value);
    else if (type === "bool" || type === "boolean") typed[key] = BOOL_TRUE.has(String(value).toLowerCase());
    else if (type === "json") typed[key] = typeof value === "string" ? JSON.parse(value) : value;
    else if (type === "duration") typed[key] = parseDuration(value);
    else if (type === "bytes") typed[key] = parseBytes(value);
    else typed[key] = value;
  }

  return deepFreeze(typed);
}

export class ConfigSnapshot {
  constructor({
    version = 1,
    env,
    map,
    typed,
    sourceGraph = [],
    provenance = {},
    overrides = [],
    diagnostics = [],
    redaction = {},
    createdAt = nowIso(),
    previousChecksum = null,
  } = {}) {
    this.version = version;
    this.env = normalizeEnvName(env);
    this.loadedAt = createdAt;
    this.sourceGraph = deepFreeze(Array.isArray(sourceGraph) ? sourceGraph.map(cloneMetadata) : []);
    this.provenance = deepFreeze(cloneMetadata(provenance || {}));
    this.overrides = deepFreeze(Array.isArray(overrides) ? overrides.map(cloneMetadata) : []);
    this.values = deepFreeze(clonePlain(map));
    this.typed = typed && typeof typed === "object" ? deepFreeze({ ...typed }) : Object.freeze({});
    this.redacted = deepFreeze(maskConfig(this.values, redaction));
    this.diagnostics = deepFreeze(Array.isArray(diagnostics) ? diagnostics.map(cloneMetadata) : []);
    this.checksum = checksumOf(this.values);
    this.previousChecksum = previousChecksum;
    this.size = Object.keys(this.values).length;
    this.sourceCount = this.sourceGraph.length;
    this.overrideCount = this.overrides.length;
    deepFreeze(this);
  }

  get(key, fallback = undefined) {
    return Object.prototype.hasOwnProperty.call(this.values, key) ? this.values[key] : fallback;
  }

  getString(key, fallback = undefined) {
    const value = this.get(key);
    return value === undefined || value === null ? fallback : String(value);
  }

  getInt(key, fallback = undefined) {
    const value = this.get(key);
    if (value === undefined || value === null || value === "") return fallback;
    const n = Number.parseInt(value, 10);
    return Number.isFinite(n) ? n : fallback;
  }

  getNumber(key, fallback = undefined) {
    const value = this.get(key);
    if (value === undefined || value === null || value === "") return fallback;
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  }

  getBool(key, fallback = undefined) {
    const value = this.get(key);
    if (value === undefined || value === null || value === "") return fallback;
    const s = String(value).trim().toLowerCase();
    if (BOOL_TRUE.has(s)) return true;
    if (BOOL_FALSE.has(s)) return false;
    return fallback;
  }

  getDuration(key, fallback = undefined) {
    const parsed = parseDuration(this.get(key));
    return parsed === undefined ? fallback : parsed;
  }

  getBytes(key, fallback = undefined) {
    const parsed = parseBytes(this.get(key));
    return parsed === undefined ? fallback : parsed;
  }

  secret(key, fallback = undefined) {
    return this.getString(key, fallback);
  }

  classify(key, options = {}) {
    return classifyKey(key, options);
  }

  explain(key) {
    if (!key) return null;
    const provenance = this.provenance?.[key] || null;
    if (!provenance) return null;
    return cloneMetadata({
      key,
      classification: this.classify(key),
      source: provenance.current || null,
      chain: provenance.chain || [],
      overridden: Array.isArray(provenance.chain) && provenance.chain.length > 1,
    });
  }

  toObject({ redacted = false } = {}) {
    return { ...(redacted ? this.redacted : this.values) };
  }

  toJSON() {
    return {
      version: this.version,
      env: this.env,
      loadedAt: this.loadedAt,
      checksum: this.checksum,
      size: this.size,
      sourceCount: this.sourceCount,
      overrideCount: this.overrideCount,
      values: this.redacted,
      diagnostics: this.diagnostics,
    };
  }

  health() {
    return {
      ok: this.diagnostics.every((item) => item?.level !== "error"),
      version: this.version,
      env: this.env,
      loadedAt: this.loadedAt,
      checksum: this.checksum,
      size: this.size,
      sourceCount: this.sourceCount,
      overrideCount: this.overrideCount,
    };
  }
}

export function createConfigSnapshot(map, options = {}) {
  const typed = options.typed || coerceTyped(map, options.schema);
  return new ConfigSnapshot({
    version: options.version || 1,
    env: options.env,
    map,
    typed,
    sourceGraph: options.sourceGraph || [],
    provenance: options.provenance || {},
    overrides: options.overrides || [],
    diagnostics: options.diagnostics || [],
    redaction: options.redaction || options.redact || {},
    previousChecksum: options.previousChecksum || null,
  });
}

export function diffSnapshots(previous, next) {
  const before = previous ? previous.values || {} : {};
  const after = next ? next.values || {} : {};
  const added = [];
  const changed = [];
  const removed = [];

  for (const key of Object.keys(after)) {
    if (!Object.prototype.hasOwnProperty.call(before, key)) added.push(key);
    else if (before[key] !== after[key]) changed.push(key);
  }

  for (const key of Object.keys(before)) {
    if (!Object.prototype.hasOwnProperty.call(after, key)) removed.push(key);
  }

  return { added, changed, removed, changedKeys: [...added, ...changed, ...removed] };
}

export function commitSnapshotToProcessEnv(snapshot, options = {}) {
  const changed = [];
  const skipped = [];
  const removed = [];
  const override = options.override === true;
  const unsetRemoved = options.unsetRemoved === true;
  const values = snapshot?.values || {};
  const previousValues = options.previousSnapshot?.values || {};

  for (const key of Object.keys(values)) {
    if (process.env[key] === undefined || override) {
      if (process.env[key] !== values[key]) changed.push(key);
      process.env[key] = values[key];
    } else {
      skipped.push(key);
    }
  }

  if (unsetRemoved) {
    for (const key of Object.keys(previousValues)) {
      if (Object.prototype.hasOwnProperty.call(values, key)) continue;
      // Delete only values still owned by the previous snapshot. If an operator
      // changed the process environment after boot, preserve that external value.
      if (process.env[key] === String(previousValues[key])) {
        delete process.env[key];
        removed.push(key);
      }
    }
  }

  return { changed, skipped, removed };
}

export default {
  ConfigSnapshot,
  createConfigSnapshot,
  diffSnapshots,
  commitSnapshotToProcessEnv,
};
