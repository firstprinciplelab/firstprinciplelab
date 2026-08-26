

"use strict";
import { CODES, err } from "../errors/index.js";

// moved import for { CODES, err }

function toBool(s) {
  const v = String(s).trim().toLowerCase();
  if (v === "true" || v === "1" || v === "yes" || v === "on") return true;
  if (v === "false" || v === "0" || v === "no" || v === "off") return false;
  throw err(CODES.SCHEMA_INVALID, `Invalid bool '${s}'`);
}
function toInt(s) {
  if (typeof s === "number" && Number.isInteger(s)) return s;
  const n = Number(s);
  if (Number.isInteger(n)) return n;
  throw err(CODES.SCHEMA_INVALID, `Invalid int '${s}'`);
}
function toFloat(s) {
  if (typeof s === "number") return s;
  const n = Number(s);
  if (!Number.isNaN(n)) return n;
  throw err(CODES.SCHEMA_INVALID, `Invalid float '${s}'`);
}
function toJson(s) {
  if (typeof s === "object") return s;
  return JSON.parse(String(s));
}
function toUrl(s) {
  const u = new URL(String(s));
  return u.toString();
}
function toHost(s) {
  const v = String(s).trim();
  if (/^[A-Za-z0-9.-]+$/.test(v) !== true) throw err(CODES.SCHEMA_INVALID, `Invalid host '${s}'`);
  return v;
}
function toPort(s) {
  const n = toInt(s);
  if (n < 1 || n > 65535) throw err(CODES.SCHEMA_INVALID, `Invalid port '${s}'`);
  return n;
}

const TYPE_COERCE = {
  string: (s) => String(s),
  int: toInt,
  float: toFloat,
  bool: toBool,
  json: toJson,
  url: toUrl,
  host: toHost,
  port: toPort,
};

function defineSchema(def, opts) {
  const strict = !!(opts && opts.strict);
  const spec = def || {};

  function validate(map) {
    const typed = {};
    const warnings = [];
    const errors = [];

    // known keys
    for (const k of Object.keys(spec)) {
      const rule = spec[k] || {};
      let v = map[k];
      if ((v === undefined || v === "") && "default" in rule) v = rule.default;

      if ((v === undefined || v === "") && rule.required === true) {
        errors.push(`Required '${k}' missing`);
        continue;
      }

      if (v !== undefined) {
        try {
          if (rule.type) {
            if (rule.type === "enum") {
              const values = rule.values || [];
              if (values.includes(v) !== true) throw err(CODES.SCHEMA_INVALID, `Enum '${k}' not in [${values.join(",")}]`);
              typed[k] = v;
            } else {
              const coerce = TYPE_COERCE[rule.type];
              if (!coerce) throw err(CODES.SCHEMA_INVALID, `Unknown type '${rule.type}' for '${k}'`);
              typed[k] = coerce(v);
            }
          } else {
            typed[k] = v;
          }
          if (typeof rule.validate === "function") {
            if (rule.validate(typed[k]) !== true) throw err(CODES.SCHEMA_INVALID, `Custom validate failed for '${k}'`);
          }
          if (rule.deprecated === true) warnings.push(`'${k}' is deprecated`);
        } catch (e) {
          errors.push(e.message);
        }
      }
    }

    if (strict === true) {
      for (const k of Object.keys(map)) {
        if (!Object.prototype.hasOwnProperty.call(spec, k)) {
          warnings.push(`Unknown key '${k}' (strict)`);
        }
      }
    }

    return { typed, warnings, errors, valid: errors.length === 0 };
  }

  return { validate };
}

export default { defineSchema };
export  { defineSchema };
