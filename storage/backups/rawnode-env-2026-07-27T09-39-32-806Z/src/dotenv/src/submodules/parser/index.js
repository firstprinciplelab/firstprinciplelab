

"use strict";
import { CODES, err } from "../errors/index.js";

// moved import for { CODES, err }

// Key pattern is configurable; default: [A-Za-z0-9_]+
function makeKeyRegex(custom) {
  if (custom && custom instanceof RegExp) return custom;
  if (typeof custom === "string") return new RegExp(custom);
  return /^[A-Za-z0-9_]+$/;
}

function trimBom(s) {
  if (s && s.charCodeAt(0) === 0xFEFF) return s.slice(1);
  return s;
}

/**
 * Parse a single logical line into { key, value, meta }.
 * Supports:
 *  - export KEY=...
 *  - quoted values with escapes
 *  - unquoted values with quote-aware inline comments
 *  - here-doc: KEY<<TAG  ...  TAG
 */
function parseLine(raw, state) {
  let line = raw;
  if (state.seenBOM === false) {
    line = trimBom(line);
    state.seenBOM = true;
  }

  if (line.startsWith("export ")) line = line.slice(7).trim();
  if (line.length === 0) return null;
  if (line[0] === "#") return null;

  // include directive (handled at config-layer; we just report it)
  const includeMatch = line.match(/^\s*#\s*include\s+(.+)\s*$/);
  if (includeMatch) {
    const inc = includeMatch[1].trim();
    return { include: inc };
  }

  // here-doc start? KEY<<TOKEN
  const hereStart = line.match(/^([A-Za-z0-9_]+)\s*<<\s*([^\s]+)\s*$/);
  if (hereStart) {
    const key = hereStart[1];
    const token = hereStart[2];
    if (state.keyRegex.test(key) !== true) throw err(CODES.BAD_KEY, `Invalid key '${key}'`);
    state.here = { key, token, lines: [] };
    return { pending: true };
  }

  // here-doc end?
  if (state.here) {
    if (line === state.here.token) {
      const v = state.here.lines.join("\n");
      const out = { key: state.here.key, value: v, meta: { multiline: true } };
      state.here = null;
      return out;
    }
    state.here.lines.push(raw);
    return { pending: true };
  }

  const m = line.match(/^([A-Za-z0-9_]+)\s*=\s*(.*)$/);
  if (!m) return null;

  const key = m[1];
  if (state.keyRegex.test(key) !== true) throw err(CODES.BAD_KEY, `Invalid key '${key}'`);

  let val = m[2] || "";
  const first = val[0], last = val[val.length - 1];

  if ((first === `"` && last === `"`) || (first === `'` && last === `'`)) {
    const quote = first;
    // strip outer quotes
    let inner = val.slice(1, -1);
    let res = "";
    let esc = false;
    for (let i = 0; i < inner.length; i++) {
      const ch = inner[i];
      if (esc === true) {
        switch (ch) {
          case "n": res += "\n"; break;
          case "r": res += "\r"; break;
          case "t": res += "\t"; break;
          case "\\": res += "\\"; break;
          case `"`: res += `"`; break;
          case `'`: res += `'`; break;
          default: res += ch; break;
        }
        esc = false;
      } else if (ch === "\\") {
        esc = true;
      } else {
        res += ch;
      }
    }
    if (esc === true) res += "\\";
    return { key, value: res, meta: { quoted: quote } };
  }

  // Unquoted: strip inline comment if preceded by whitespace.
  const hashIdx = val.indexOf(" #");
  if (hashIdx !== -1) {
    val = val.slice(0, hashIdx).trim();
  } else if (val.startsWith("#")) {
    val = "";
  }
  return { key, value: val.trim(), meta: { quoted: "none" } };
}

export default { parseLine, makeKeyRegex };
export { parseLine, makeKeyRegex };
