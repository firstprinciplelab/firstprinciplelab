"use strict";

/**
 * RawNode dotenv redaction and secret classification.
 *
 * Goals:
 * - one central redaction policy for CLI, HTTP admin server, logs, metrics, events,
 *   explain traces, and snapshots
 * - secure by default: values that look secret are never printed unless explicitly revealed
 * - schema-aware: rules may mark variables as { visibility: 'secret' } or { type: 'secret' }
 */

const DEFAULT_SECRET_TOKENS = Object.freeze([
  "SECRET",
  "TOKEN",
  "PASSWORD",
  "PASSWD",
  "PWD",
  "PRIVATE_KEY",
  "PUBLIC_KEY",
  "API_KEY",
  "ACCESS_KEY",
  "CLIENT_SECRET",
  "SIGNING_KEY",
  "APP_KEY",
  "SESSION_SECRET",
  "AUTH_SECRET",
  "JWT_SECRET",
  "JWT_PRIVATE_KEY",
  "DATABASE_URL",
  "REDIS_URL",
  "MONGO_URL",
  "URI",
]);

const PUBLIC_FALSE_POSITIVES = Object.freeze([
  "PUBLIC_KEYWORD",
  "KEYWORD",
  "MONKEY",
]);

function normalizeKey(key) {
  return String(key || "").trim();
}

function normalizeUpperKey(key) {
  return normalizeKey(key).toUpperCase().replace(/[^A-Z0-9]+/g, "_");
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function ruleFor(schema, key) {
  if (!schema || !isPlainObject(schema)) return null;
  if (isPlainObject(schema[key])) return schema[key];
  if (schema.rules && isPlainObject(schema.rules) && isPlainObject(schema.rules[key])) return schema.rules[key];
  return null;
}

function classifyKey(key, options = {}) {
  const name = normalizeKey(key);
  const upper = normalizeUpperKey(name);
  const schemaRule = ruleFor(options.schema, name);

  if (schemaRule) {
    const visibility = String(schemaRule.visibility || schemaRule.classification || "").toLowerCase();
    const type = String(schemaRule.type || "").toLowerCase();
    if (visibility === "public") return "public";
    if (visibility === "internal") return "internal";
    if (visibility === "secret" || type === "secret" || type === "secret:key-material") return "secret";
  }

  const publicFalsePositives = Array.isArray(options.publicFalsePositives)
    ? options.publicFalsePositives.map(normalizeUpperKey)
    : PUBLIC_FALSE_POSITIVES;

  if (publicFalsePositives.includes(upper)) return "public";

  const publicKeys = Array.isArray(options.publicKeys)
    ? options.publicKeys.map(normalizeUpperKey)
    : [];

  if (publicKeys.includes(upper)) return "public";

  const secretKeys = Array.isArray(options.secretKeys)
    ? options.secretKeys.map(normalizeUpperKey)
    : [];

  if (secretKeys.includes(upper)) return "secret";

  const tokens = Array.isArray(options.secretTokens)
    ? options.secretTokens.map(normalizeUpperKey)
    : DEFAULT_SECRET_TOKENS;

  for (const token of tokens) {
    if (!token) continue;
    if (upper === token || upper.includes(`_${token}`) || upper.includes(`${token}_`) || upper.includes(token)) {
      return "secret";
    }
  }

  return options.defaultClassification || "internal";
}

function defaultPredicate(key, options = {}) {
  return classifyKey(key, options) === "secret";
}

function mask(value, options = {}) {
  if (value === undefined || value === null) return value;
  const placeholder = options.placeholder || "[redacted]";
  if (options.mode === "fixed" || options.keepEdges === false) return placeholder;

  const s = String(value);
  if (!s) return placeholder;
  if (s.length <= 8) return placeholder;

  const head = Math.max(1, Math.min(Number(options.head ?? 2), 6));
  const tail = Math.max(1, Math.min(Number(options.tail ?? 2), 6));
  if (s.length <= head + tail + 4) return placeholder;

  return `${s.slice(0, head)}…${s.slice(-tail)}`;
}

function redactValue(key, value, options = {}) {
  const classification = classifyKey(key, options);
  if (classification === "secret") return mask(value, options);
  return value;
}

function redactEntry(key, value, options = {}) {
  const classification = classifyKey(key, options);
  return {
    key,
    value: classification === "secret" ? mask(value, options) : value,
    classification,
    redacted: classification === "secret",
  };
}

function maskConfig(map, predicateOrOptions) {
  const input = map || {};
  const out = {};

  const options = typeof predicateOrOptions === "function"
    ? { predicate: predicateOrOptions }
    : (predicateOrOptions || {});

  const pred = typeof options.predicate === "function"
    ? options.predicate
    : (key) => defaultPredicate(key, options);

  for (const k of Object.keys(input)) {
    out[k] = pred(k, input[k]) ? mask(input[k], options) : input[k];
  }

  return out;
}

function createRedactor(options = {}) {
  return {
    classify: (key) => classifyKey(key, options),
    isSecret: (key) => defaultPredicate(key, options),
    value: (key, value) => redactValue(key, value, options),
    entry: (key, value) => redactEntry(key, value, options),
    map: (map) => maskConfig(map, options),
  };
}

function redactDiagnostic(input, options = {}) {
  if (input == null) return input;
  if (typeof input === "string") return input;
  if (Array.isArray(input)) return input.map((item) => redactDiagnostic(item, options));
  if (!isPlainObject(input)) return input;

  const out = {};
  for (const [key, value] of Object.entries(input)) {
    if (defaultPredicate(key, options)) {
      out[key] = mask(value, options);
    } else if (isPlainObject(value) || Array.isArray(value)) {
      out[key] = redactDiagnostic(value, options);
    } else {
      out[key] = value;
    }
  }
  return out;
}

export default {
  DEFAULT_SECRET_TOKENS,
  classifyKey,
  defaultPredicate,
  mask,
  redactValue,
  redactEntry,
  maskConfig,
  createRedactor,
  redactDiagnostic,
};

export {
  DEFAULT_SECRET_TOKENS,
  classifyKey,
  defaultPredicate,
  mask,
  redactValue,
  redactEntry,
  maskConfig,
  createRedactor,
  redactDiagnostic,
};

