

"use strict";
import { CODES, err } from "../errors/index.js";

// moved import for { CODES, err }

const EXP = /\${([^}]+)}/g; // inside: VAR, VAR:-d, VAR:?m, VAR:+a  (with optional filters by |pipe)

function applyFilters(value, spec, filters) {
  if (!filters || typeof filters !== "object") return value;
  const parts = spec.split("|").map((s)=>s.trim());
  // first segment is the expansion itself; subsequent are filters
  let v = value;
  for (let i = 1; i < parts.length; i++) {
    const fn = filters[parts[i]];
    if (typeof fn === "function") v = String(fn(v));
  }
  return v;
}

function expand(map, opts) {
  const strict = !!(opts && opts.strict);
  const filters = opts && opts.filters ? opts.filters : null;

  const env = Object.create(null);
  const errors = [];
  const warnings = [];

  const visiting = new Set();
  const resolved = new Map();

  function getRaw(k) {
    if (Object.prototype.hasOwnProperty.call(map, k)) return map[k];
    if (process.env[k] !== undefined) return process.env[k];
    return undefined;
  }

  function resolveKey(k, path) {
    if (resolved.has(k)) return resolved.get(k);
    if (visiting.has(k)) {
      const e = err(CODES.EXPAND_CYCLE, `Cycle in expansion: ${[...visiting, k].join(" -> ")}`);
      errors.push(e.message);
      return "";
    }
    visiting.add(k);
    const raw = getRaw(k);
    if (raw === undefined || raw === "") {
      visiting.delete(k);
      if (strict === true) {
        const e = err(CODES.EXPAND_UNSET_STRICT, `Missing required variable '${k}' in strict mode`);
        errors.push(e.message);
      }
      resolved.set(k, "");
      return "";
    }
    const val = resolveValue(String(raw), path ? path : [k]);
    resolved.set(k, val);
    visiting.delete(k);
    return val;
  }

  function resolveValue(text, path) {
    return text.replace(EXP, (m, innerSpec) => {
      // support filters: EXPRESSION |upper|lower
      const spec = innerSpec.trim();
      // Split operator forms first (before filters piped)
      const pipeIdx = spec.indexOf("|");
      const head = pipeIdx === -1 ? spec : spec.slice(0, pipeIdx).trim();

      // operator decode
      const opMatch = head.match(/^([A-Za-z0-9_]+)(?::([-+?])([^]*))?$/);
      if (!opMatch) return "";
      const key = opMatch[1];
      const op = opMatch[2] || "";
      const tail = opMatch[3] !== undefined ? opMatch[3] : "";

      let base;
      switch (op) {
        case "": {
          base = resolveKey(key, path);
          break;
        }
        case "-": {
          const cur = getRaw(key);
          base = (cur === undefined || cur === "") ? resolveValue(tail, path) : resolveKey(key, path);
          break;
        }
        case "?": {
          const cur2 = getRaw(key);
          if (cur2 === undefined || cur2 === "") {
            const msg = resolveValue(tail, path);
            errors.push(msg || `Missing required variable '${key}'`);
            return "";
          }
          base = resolveKey(key, path);
          break;
        }
        case "+": {
          const cur3 = getRaw(key);
          base = (cur3 === undefined || cur3 === "") ? "" : resolveValue(tail, path);
          break;
        }
        default:
          base = "";
      }

      const withFilters = pipeIdx === -1 ? base : applyFilters(base, spec, filters);
      return withFilters;
    });
  }

  for (const k of Object.keys(map)) {
    env[k] = resolveValue(String(map[k]), [k]);
  }

  return { env, errors, warnings };
}

export default { expand };
