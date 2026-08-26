
'use strict';

// src/rawmongo/orm/validator.js

import BSON from "#bson";
import { deepClone } from "../utils/document.js";
import { RawMongoValidationError } from "../errors.js";

const { ObjectId } = BSON;

// Schema compile cache (schemaObject -> compiledMeta)
const SCHEMA_CACHE = new WeakMap();

// Keys that indicate a "rule object" instead of a nested schema object.

const BLOCKED_KEYS = new Set(["__proto__", "prototype", "constructor"]);
const PROFILE_LIMITS = Object.freeze({
  production: Object.freeze({
    maxDepth: 32,
    maxKeys: 10_000,
    maxArrayItems: 100_000,
    maxStringBytes: 2 * 1024 * 1024,
    maxInputBytes: 16 * 1024 * 1024,
    blockedKeyPolicy: "reject",
    getterPolicy: "skip",
    cyclePolicy: "reject",
  }),
  strict: Object.freeze({
    maxDepth: 24,
    maxKeys: 4_096,
    maxArrayItems: 25_000,
    maxStringBytes: 512 * 1024,
    maxInputBytes: 4 * 1024 * 1024,
    blockedKeyPolicy: "reject",
    getterPolicy: "reject",
    cyclePolicy: "reject",
  }),
});

function byteLength(value) {
  if (typeof value === "string") return Buffer.byteLength(value);
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return value.byteLength;
  return 0;
}

function isTraversable(value) {
  return Array.isArray(value) || isPlainObject(value);
}

function validationFailure(path, message, code, options = {}, details = null) {
  const fullMessage = message.startsWith("Validation Error:") ? message : `Validation Error: ${message}`;
  const profile = options.profile || "compat";
  if (options.structuredErrors === true || profile !== "compat") {
    return new RawMongoValidationError(fullMessage, {
      errors: [{ path: path || null, code, message: fullMessage, details }],
      details: { path: path || null, code, ...(details || {}) },
      phase: "validation",
    });
  }
  const error = new Error(fullMessage);
  error.code = code;
  error.path = path || null;
  return error;
}

function resolvedLimits(options = {}) {
  const profile = options.profile || "compat";
  const base = PROFILE_LIMITS[profile] || null;
  if (!base && !options.limits && !options.security) return null;
  return { ...(base || {}), ...(options.limits || {}), ...(options.security || {}) };
}

function inspectInput(root, options = {}) {
  const limits = resolvedLimits(options);
  if (!limits || root == null || typeof root !== "object") return;
  const seen = new WeakSet();
  const stack = [{ value: root, path: options.pathPrefix || "", depth: 0 }];
  let keys = 0;
  let bytes = 0;
  while (stack.length) {
    const { value, path, depth } = stack.pop();
    if (value == null || typeof value !== "object" || !isTraversable(value)) continue;
    if (seen.has(value)) {
      if (limits.cyclePolicy !== "allow") throw validationFailure(path, `cycle detected at '${path || "<root>"}'.`, "RAWMONGO_VALIDATION_CYCLE", options);
      continue;
    }
    seen.add(value);
    if (Number.isFinite(limits.maxDepth) && depth > limits.maxDepth) {
      throw validationFailure(path, `maximum depth ${limits.maxDepth} exceeded at '${path || "<root>"}'.`, "RAWMONGO_VALIDATION_DEPTH", options);
    }
    if (Array.isArray(value) && Number.isFinite(limits.maxArrayItems) && value.length > limits.maxArrayItems) {
      throw validationFailure(path, `array '${path || "<root>"}' exceeds ${limits.maxArrayItems} items.`, "RAWMONGO_VALIDATION_ARRAY_LIMIT", options);
    }
    for (const key of Reflect.ownKeys(value)) {
      if (typeof key !== "string") continue;
      keys++;
      const childPath = path ? `${path}.${key}` : key;
      if (Number.isFinite(limits.maxKeys) && keys > limits.maxKeys) {
        throw validationFailure(childPath, `document exceeds ${limits.maxKeys} keys.`, "RAWMONGO_VALIDATION_KEY_LIMIT", options);
      }
      if (BLOCKED_KEYS.has(key) && limits.blockedKeyPolicy === "reject") {
        throw validationFailure(childPath, `blocked key '${key}' is not allowed.`, "RAWMONGO_VALIDATION_BLOCKED_KEY", options);
      }
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!descriptor) continue;
      if (descriptor.get && limits.getterPolicy === "reject") {
        throw validationFailure(childPath, `getter-backed field '${childPath}' is not allowed.`, "RAWMONGO_VALIDATION_GETTER", options);
      }
      if (descriptor.get && limits.getterPolicy === "skip") continue;
      const child = descriptor.value;
      const size = byteLength(child);
      bytes += size;
      if (typeof child === "string" && Number.isFinite(limits.maxStringBytes) && size > limits.maxStringBytes) {
        throw validationFailure(childPath, `string '${childPath}' exceeds ${limits.maxStringBytes} bytes.`, "RAWMONGO_VALIDATION_STRING_LIMIT", options);
      }
      if (Number.isFinite(limits.maxInputBytes) && bytes > limits.maxInputBytes) {
        throw validationFailure(childPath, `document exceeds ${limits.maxInputBytes} inspected bytes.`, "RAWMONGO_VALIDATION_INPUT_LIMIT", options);
      }
      if (child && typeof child === "object" && isTraversable(child)) {
        stack.push({ value: child, path: childPath, depth: depth + 1 });
      }
    }
  }
}

const RULE_KEYS = new Set([
  "type",
  "of",
  "schema",
  "required",
  "default",
  "enum",
  "min",
  "max",
  "minlength",
  "maxlength",
  "match",
  "validate",
  "ref",
  "cast",
  "trim",
  "lowercase",
  "uppercase",
  "immutable",
  "select",
  "index",
  "unique",
]);

function isPlainObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

export class Validator {
  /**
   * Compile a schema into a fast, reusable structure.
   * @param {Object} schema
   * @returns {{ entries: Array<{path:string, rule:Object}>, rules: Object, pathSet: Set<string> }}
   */
  static compile(schema) {
    if (!schema) return null;

    const cached = SCHEMA_CACHE.get(schema);
    if (cached) return cached;

    const entries = [];
    const rules = Object.create(null);
    const pathSet = new Set();

    // for..in avoids allocating Object.entries arrays
    for (const path in schema) {
      const baseRule = this._normalizeRule(schema[path]);
      const normalized = baseRule && typeof baseRule === "object" ? { ...baseRule } : baseRule;
      if (normalized?.of && typeof normalized.of === "object") normalized.of = { ...normalized.of };
      if (Array.isArray(normalized?.enum)) normalized.enumSet = new Set(normalized.enum);
      if (Array.isArray(normalized?.of?.enum)) normalized.of.enumSet = new Set(normalized.of.enum);
      entries.push({ path, rule: normalized });
      rules[path] = normalized;
      pathSet.add(path);
    }

    const compiled = { entries, rules, pathSet };
    SCHEMA_CACHE.set(schema, compiled);
    return compiled;
  }

  /**
   * Validates a document against a schema definition.
   * - Applies defaults
   * - Optionally casts values (mongoose-like)
   * - Supports arrays ([String], [{...}]) and nested objects ({ profile: { age: Number } })
   *
   * @param {Object} doc
   * @param {Object} schema
   * @param {Object} [options]
   * @param {boolean} [options.mutate=false] - mutate the provided doc instead of cloning it
   * @param {boolean} [options.strict=false] - strip unknown keys (not in schema)
   * @param {boolean} [options.cast=true] - cast values when possible
   * @param {boolean} [options.applyDefaults=true]
   * @param {string}  [options.pathPrefix=""] - for nested error messages
   * @returns {Object} validated doc (cloned or mutated depending on options)
   */
  static validate(doc, schema, options = {}) {
    if (!schema) return doc;

    const compiled = this.compile(schema);
    if (!compiled) return doc;
    inspectInput(doc, options);

    const mutate = options.mutate === true;
    const strict = options.strict === true;
    const cast = options.cast !== false;
    const applyDefaults = options.applyDefaults !== false;
    const pathPrefix = options.pathPrefix || "";

    const out = mutate ? (doc || {}) : { ...(doc || {}) };

    // Strict mode: strip unknown keys (fast path via for..in)
    if (strict) {
      for (const k in out) {
        if (k === "_id") continue; // always allow _id
        if (!compiled.pathSet.has(k)) delete out[k];
      }
    }

    const entries = compiled.entries;
    for (let i = 0; i < entries.length; i++) {
      const { path, rule } = entries[i];

      let value = out[path];

      // Defaults (only if strictly undefined)
      if (value === undefined && applyDefaults && rule.default !== undefined) {
        value = typeof rule.default === "function" ? rule.default() : deepClone(rule.default);
        out[path] = value;
      }

      // Required
      if (rule.required) {
        const missing = value === undefined || value === null || value === "";
        if (missing) {
          throw new Error(`Validation Error: Field '${pathPrefix + path}' is required.`);
        }
      }

      // If value is null/undefined and not required, skip the rest.
      if (value === undefined || value === null) continue;

      // Cast (mongoose-like, but safe)
      if (cast && rule.cast !== false && rule.type) {
        const casted = this.castValue(value, rule);
        if (casted !== value) {
          value = casted;
          out[path] = casted;
        }
      }

      // Type check (+ nested schema checks)
      this._checkRuleType(pathPrefix + path, value, rule, options);

      // Enum
      if (rule.enum && !(rule.enumSet ? rule.enumSet.has(value) : rule.enum.includes(value))) {
        throw new Error(
          `Validation Error: Field '${pathPrefix + path}' must be one of [${rule.enum.join(", ")}].`
        );
      }

      // Min/Max (Numbers & Dates)
      if (typeof value === "number") {
        if (rule.min !== undefined && value < rule.min)
          throw new Error(`Validation Error: '${pathPrefix + path}' must be >= ${rule.min}`);
        if (rule.max !== undefined && value > rule.max)
          throw new Error(`Validation Error: '${pathPrefix + path}' must be <= ${rule.max}`);
      } else if (value instanceof Date) {
        const t = value.getTime();
        if (!Number.isNaN(t)) {
          if (rule.min !== undefined) {
            const minT = rule.min instanceof Date ? rule.min.getTime() : Number(rule.min);
            if (!Number.isNaN(minT) && t < minT)
              throw new Error(`Validation Error: '${pathPrefix + path}' must be >= ${rule.min}`);
          }
          if (rule.max !== undefined) {
            const maxT = rule.max instanceof Date ? rule.max.getTime() : Number(rule.max);
            if (!Number.isNaN(maxT) && t > maxT)
              throw new Error(`Validation Error: '${pathPrefix + path}' must be <= ${rule.max}`);
          }
        }
      }

      // Minlength/Maxlength (Strings)
      if (typeof value === "string") {
        if (rule.minlength !== undefined && value.length < rule.minlength)
          throw new Error(
            `Validation Error: '${pathPrefix + path}' length must be >= ${rule.minlength}`
          );
        if (rule.maxlength !== undefined && value.length > rule.maxlength)
          throw new Error(
            `Validation Error: '${pathPrefix + path}' length must be <= ${rule.maxlength}`
          );
      }

      // Regex (Strings)
      if (rule.match && typeof value === "string") {
        if (!rule.match.test(value)) {
          throw new Error(`Validation Error: '${pathPrefix + path}' format is invalid.`);
        }
      }

      // Custom validate. Promise-returning validators are rejected from the
      // synchronous API instead of being accidentally treated as truthy.
      if (rule.validate && options.skipCustomValidation !== true) {
        const validator = typeof rule.validate === "function"
          ? rule.validate
          : (isPlainObject(rule.validate) ? rule.validate.validator : null);
        if (typeof validator === "function") {
          const ok = validator(value, out);
          if (ok && typeof ok.then === "function") {
            throw new Error(`Validation Error: '${pathPrefix + path}' uses an async validator. Call validateAsync().`);
          }
          if (ok === false) {
            const message = isPlainObject(rule.validate) ? rule.validate.message : null;
            const msg = typeof message === "function" ? message({ path: pathPrefix + path, value }) : message;
            throw new Error(msg || `Validation Error: '${pathPrefix + path}' is invalid.`);
          }
        }
      }
    }

    return out;
  }


  static async validateAsync(doc, schema, options = {}) {
    const out = this.validate(doc, schema, { ...options, skipCustomValidation: true });
    const compiled = this.compile(schema);
    if (!compiled) return out;
    const pathPrefix = options.pathPrefix || "";
    const signal = options.signal;
    const deadlineAt = options.deadlineAt || (options.deadlineMS > 0 ? Date.now() + Number(options.deadlineMS) : 0);
    for (const { path, rule } of compiled.entries) {
      if (signal?.aborted) throw signal.reason || new Error("Validation aborted.");
      if (deadlineAt && Date.now() >= deadlineAt) throw new Error("Validation deadline exceeded.");
      if (!rule.validate) continue;
      const validator = typeof rule.validate === "function"
        ? rule.validate
        : (isPlainObject(rule.validate) ? rule.validate.validator : null);
      if (typeof validator !== "function") continue;
      const value = out[path];
      const ok = await validator(value, out);
      if (ok === false) {
        const message = isPlainObject(rule.validate) ? rule.validate.message : null;
        const msg = typeof message === "function" ? message({ path: pathPrefix + path, value }) : message;
        throw new Error(msg || `Validation Error: '${pathPrefix + path}' is invalid.`);
      }
    }
    return out;
  }

  static validateDetailed(doc, schema, options = {}) {
    try {
      return { ok: true, data: this.validate(doc, schema, { ...options, structuredErrors: true }), errors: [] };
    } catch (error) {
      const errors = Array.isArray(error?.errors)
        ? error.errors
        : [{ path: error?.path || null, code: error?.code || "RAWMONGO_VALIDATION_ERROR", message: error?.message || String(error) }];
      return { ok: false, data: null, errors, error };
    }
  }

  static async validateAsyncDetailed(doc, schema, options = {}) {
    try {
      return { ok: true, data: await this.validateAsync(doc, schema, { ...options, structuredErrors: true }), errors: [] };
    } catch (error) {
      const errors = Array.isArray(error?.errors)
        ? error.errors
        : [{ path: error?.path || null, code: error?.code || "RAWMONGO_VALIDATION_ERROR", message: error?.message || String(error) }];
      return { ok: false, data: null, errors, error };
    }
  }

  /**
   * Cast a value according to a normalized rule.
   * This is intentionally conservative to avoid surprising conversions.
   */
  static castValue(value, rule) {
    const type = rule.type;

    // Arrays
    if (type === Array) {
      // We intentionally do not cast non-arrays into arrays.
      // Element casting happens in _checkRuleType() to avoid double iteration.
      return value;
    }

    // Nested objects (subdocuments)
    // We intentionally do not validate/cast here; nested validation happens in _checkRuleType()
    // to preserve correct pathPrefix error messages.

    // String transforms
    if (type === String) {
      if (typeof value !== "string") {
        // mongoose-like: allow primitive-to-string
        if (typeof value === "number" || typeof value === "boolean" || value instanceof Date) {
          value = String(value);
        } else {
          return value;
        }
      }
      if (rule.trim) value = value.trim();
      if (rule.lowercase) value = value.toLowerCase();
      if (rule.uppercase) value = value.toUpperCase();
      return value;
    }

    // Number
    if (type === Number) {
      if (typeof value === "number") return value;
      if (typeof value === "string") {
        const s = value.trim();
        if (s === "") return value;
        const n = Number(s);
        if (!Number.isNaN(n) && Number.isFinite(n)) return n;
      }
      return value;
    }

    // Boolean
    if (type === Boolean) {
      if (typeof value === "boolean") return value;
      if (value === 1 || value === 0) return Boolean(value);
      if (typeof value === "string") {
        const s = value.trim().toLowerCase();
        if (s === "true") return true;
        if (s === "false") return false;
        if (s === "1") return true;
        if (s === "0") return false;
      }
      return value;
    }

    // Date
    if (type === Date) {
      if (value instanceof Date) return value;
      if (typeof value === "string" || typeof value === "number") {
        const d = new Date(value);
        if (!Number.isNaN(d.getTime())) return d;
      }
      return value;
    }

    // ObjectId
    if (type === ObjectId) {
      if (value instanceof ObjectId) return value;
      if (typeof value === "string" && ObjectId.isValid(value)) return new ObjectId(value);
      return value;
    }

    return value;
  }

  static _normalizeRule(rule) {
    // Shorthand: { name: String } -> { type: String }
    if (typeof rule === "function") {
      return { type: rule };
    }

    // Shorthand arrays:
    //   tags: [String]
    //   comments: [{ body: String }]
    if (Array.isArray(rule)) {
      if (rule.length === 0) return { type: Array };
      const first = rule[0];
      // [String]
      if (typeof first === "function") {
        return { type: Array, of: { type: first } };
      }
      // [{...}] nested schema
      if (isPlainObject(first)) {
        // If it looks like a rule object, treat it as rule; otherwise nested schema
        const normalized = this._normalizeRule(first);
        // If normalize turned it into nested { type:Object, schema }, keep it.
        return { type: Array, of: normalized };
      }
      return { type: Array };
    }

    // Nested schema object: { profile: { age: Number } }
    if (isPlainObject(rule)) {
      // If it doesn't include rule keys, treat as nested schema definition.
      let hasRuleKey = false;
      for (const k in rule) {
        if (RULE_KEYS.has(k)) {
          hasRuleKey = true;
          break;
        }
      }

      if (!hasRuleKey) {
        return { type: Object, schema: rule };
      }

      // Rule object with type: [String] or type: Array + of
      if (Array.isArray(rule.type)) {
        const arr = rule.type;
        if (arr.length === 0) return { ...rule, type: Array };
        const first = arr[0];
        if (typeof first === "function") return { ...rule, type: Array, of: { type: first } };
        if (isPlainObject(first)) return { ...rule, type: Array, of: this._normalizeRule(first) };
        return { ...rule, type: Array };
      }

      // Rule object with type: String/Number/etc
      if (rule.type === Array && rule.of) {
        return { ...rule, type: Array, of: this._normalizeRule(rule.of) };
      }

      // Rule object with direct 'of' but no explicit Array type
      if (!rule.type && rule.of) {
        return { ...rule, type: Array, of: this._normalizeRule(rule.of) };
      }

      // If rule.type missing but rule.ref exists, assume ObjectId
      if (!rule.type && rule.ref) {
        return { ...rule, type: ObjectId };
      }

      return rule;
    }

    // Fallback: allow anything
    return { type: null };
  }

  static _checkRuleType(path, value, rule, options) {
    const type = rule.type;

    // Arrays
    if (type === Array) {
      if (!Array.isArray(value)) {
        throw new Error(`Validation Error: '${path}' must be an Array.`);
      }

      const ofRule = rule.of;
      if (!ofRule) return;

      for (let i = 0; i < value.length; i++) {
        const v = value[i];
        if (v === undefined || v === null) continue;

        // Optional per-element cast (if global cast enabled)
        const cast = options.cast !== false && ofRule.cast !== false;
        let vv = v;

        if (cast && ofRule.type) {
          const casted = this.castValue(vv, ofRule);
          if (casted !== vv) {
            vv = casted;
            value[i] = casted;
          }
        }

        this._checkRuleType(`${path}[${i}]`, vv, ofRule, options);

        // enum check for array elements
        if (ofRule.enum && !(ofRule.enumSet ? ofRule.enumSet.has(vv) : ofRule.enum.includes(vv))) {
          throw new Error(
            `Validation Error: Field '${path}[${i}]' must be one of [${ofRule.enum.join(", ")}].`
          );
        }
      }
      return;
    }

    // Nested objects
    if (type === Object && rule.schema) {
      if (!isPlainObject(value)) {
        throw new Error(`Validation Error: '${path}' must be an Object.`);
      }
      // Validate nested (mutate for speed)
      this.validate(value, rule.schema, {
        ...options,
        mutate: true,
        pathPrefix: path + ".",
      });
      return;
    }

    // Primitive/ObjectId types
    this._checkType(path, value, type);
  }

  static _checkType(path, value, type) {
    if (!type) return;

    // String
    if (type === String) {
      if (typeof value !== "string") throw new Error(`Validation Error: '${path}' must be a String.`);
      return;
    }

    // Number
    if (type === Number) {
      if (typeof value !== "number" || Number.isNaN(value))
        throw new Error(`Validation Error: '${path}' must be a Number.`);
      return;
    }

    // Boolean
    if (type === Boolean) {
      if (typeof value !== "boolean")
        throw new Error(`Validation Error: '${path}' must be a Boolean.`);
      return;
    }

    // Date
    if (type === Date) {
      if (!(value instanceof Date) || Number.isNaN(value.getTime()))
        throw new Error(`Validation Error: '${path}' must be a Date.`);
      return;
    }

    // ObjectId
    if (type === ObjectId) {
      if (!(value instanceof ObjectId) && !ObjectId.isValid(value)) {
        throw new Error(`Validation Error: '${path}' must be a valid ObjectId.`);
      }
      return;
    }

    // Object
    if (type === Object) {
      if (!isPlainObject(value)) throw new Error(`Validation Error: '${path}' must be an Object.`);
      return;
    }

    // Anything else: best-effort instanceof
    if (!(value instanceof type)) {
      const name = type?.name || "Type";
      throw new Error(`Validation Error: '${path}' must be a ${name}.`);
    }
  }
}
