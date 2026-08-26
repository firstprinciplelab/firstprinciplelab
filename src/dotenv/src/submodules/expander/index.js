"use strict";

import { CODES, err } from "../errors/index.js";

const EXPANSION = /\${([^}]+)}/g;
const KEY_PATTERN = "[A-Za-z_][A-Za-z0-9_.-]*";

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function applyFilters(value, spec, filters) {
  if (!filters || typeof filters !== "object") return value;
  const parts = spec.split("|").map((part) => part.trim());
  let output = value;
  for (let index = 1; index < parts.length; index++) {
    const filter = filters[parts[index]];
    if (typeof filter === "function") output = String(filter(output));
  }
  return output;
}

function diagnostic(level, code, message, extra = {}) {
  return { level, code, message, ...extra };
}

/**
 * Expand a fully merged environment map.
 *
 * Unlike line-by-line interpolation, this resolves references only after every
 * configured file layer has been parsed and merged. It therefore supports a
 * value in an early fragment referencing a secret supplied by a later layer.
 */
function expand(map, options = {}) {
  const strict = options.strict === true;
  const filters = options.filters && typeof options.filters === "object" ? options.filters : null;
  const processMap = isPlainObject(options.processEnv) ? options.processEnv : process.env;
  const useProcessEnv = options.useProcessEnv !== false;
  const preserveUnresolved = options.preserveUnresolved === true;
  const maxDepth = Math.max(1, Number(options.maxDepth || 64));

  const env = Object.create(null);
  const errors = [];
  const warnings = [];
  const diagnostics = [];
  const references = Object.create(null);
  const unresolved = new Set();
  const cycles = [];
  const visiting = [];
  const visitingSet = new Set();
  const resolved = new Map();

  function hasRaw(key) {
    return Object.prototype.hasOwnProperty.call(map || {}, key)
      || (useProcessEnv && Object.prototype.hasOwnProperty.call(processMap || {}, key));
  }

  function getRaw(key) {
    if (Object.prototype.hasOwnProperty.call(map || {}, key)) return map[key];
    if (useProcessEnv && Object.prototype.hasOwnProperty.call(processMap || {}, key)) return processMap[key];
    return undefined;
  }

  function rememberReference(owner, dependency) {
    if (!owner) return;
    if (!references[owner]) references[owner] = [];
    if (!references[owner].includes(dependency)) references[owner].push(dependency);
  }

  function reportMissing(key, owner, expression) {
    unresolved.add(key);
    const message = `Missing variable '${key}' referenced by '${owner || "<value>"}'.`;
    if (strict) {
      const e = err(CODES.EXPAND_UNSET_STRICT, message);
      errors.push(e.message);
      diagnostics.push(diagnostic("error", "DOTENV_EXPAND_UNRESOLVED", message, { key, owner, expression }));
    } else {
      warnings.push(message);
      diagnostics.push(diagnostic("warning", "DOTENV_EXPAND_UNRESOLVED", message, { key, owner, expression }));
    }
  }

  function resolveKey(key, owner, depth) {
    rememberReference(owner, key);
    if (resolved.has(key)) return resolved.get(key);

    if (depth > maxDepth) {
      const message = `Expansion depth exceeded ${maxDepth} while resolving '${key}'.`;
      errors.push(message);
      diagnostics.push(diagnostic("error", "DOTENV_EXPAND_MAX_DEPTH", message, { key, owner, maxDepth }));
      return "";
    }

    if (visitingSet.has(key)) {
      const cycleStart = visiting.indexOf(key);
      const cycle = [...visiting.slice(cycleStart), key];
      const message = `Cycle in expansion: ${cycle.join(" -> ")}`;
      const e = err(CODES.EXPAND_CYCLE, message);
      errors.push(e.message);
      cycles.push(cycle);
      diagnostics.push(diagnostic("error", "DOTENV_EXPAND_CYCLE", message, { key, owner, cycle }));
      return "";
    }

    const raw = getRaw(key);
    if (!hasRaw(key)) {
      reportMissing(key, owner, `\${${key}}`);
      return preserveUnresolved ? `\${${key}}` : "";
    }
    if (raw === "") {
      resolved.set(key, "");
      return "";
    }

    visiting.push(key);
    visitingSet.add(key);
    const value = resolveValue(String(raw), key, depth + 1);
    visiting.pop();
    visitingSet.delete(key);
    resolved.set(key, value);
    return value;
  }

  function resolveValue(text, owner, depth = 0) {
    return String(text).replace(EXPANSION, (match, innerSpec) => {
      const spec = innerSpec.trim();
      const pipeIndex = spec.indexOf("|");
      const head = pipeIndex === -1 ? spec : spec.slice(0, pipeIndex).trim();
      const operatorPattern = new RegExp(`^(${KEY_PATTERN})(?::([-+?])([^]*))?$`);
      const operatorMatch = head.match(operatorPattern);

      if (!operatorMatch) {
        const message = `Invalid interpolation expression '${match}' in '${owner || "<value>"}'.`;
        if (strict) errors.push(message);
        else warnings.push(message);
        diagnostics.push(diagnostic(strict ? "error" : "warning", "DOTENV_EXPAND_INVALID_EXPRESSION", message, { owner, expression: match }));
        return preserveUnresolved ? match : "";
      }

      const key = operatorMatch[1];
      const operator = operatorMatch[2] || "";
      const tail = operatorMatch[3] !== undefined ? operatorMatch[3] : "";
      rememberReference(owner, key);

      let base;
      switch (operator) {
        case "": {
          if (!hasRaw(key)) {
            reportMissing(key, owner, match);
            base = preserveUnresolved ? match : "";
          } else {
            base = resolveKey(key, owner, depth + 1);
          }
          break;
        }
        case "-": {
          const raw = getRaw(key);
          base = raw === undefined || raw === ""
            ? resolveValue(tail, owner, depth + 1)
            : resolveKey(key, owner, depth + 1);
          break;
        }
        case "?": {
          const raw = getRaw(key);
          if (raw === undefined || raw === "") {
            const message = resolveValue(tail, owner, depth + 1) || `Missing required variable '${key}'`;
            errors.push(message);
            unresolved.add(key);
            diagnostics.push(diagnostic("error", "DOTENV_EXPAND_REQUIRED", message, { key, owner, expression: match }));
            base = preserveUnresolved ? match : "";
          } else {
            base = resolveKey(key, owner, depth + 1);
          }
          break;
        }
        case "+": {
          const raw = getRaw(key);
          base = raw === undefined || raw === "" ? "" : resolveValue(tail, owner, depth + 1);
          break;
        }
        default:
          base = "";
      }

      return pipeIndex === -1 ? base : applyFilters(base, spec, filters);
    });
  }

  for (const key of Object.keys(map || {})) {
    env[key] = resolveKey(key, key, 0);
  }

  return {
    env,
    errors,
    warnings,
    diagnostics,
    references,
    unresolved: [...unresolved].sort(),
    cycles,
  };
}

export { expand };
export default { expand };
