"use strict";

// tolerant parse: strip BOM; optionally strip comments and trailing commas
function safeJsonParse(s, { tolerant=false, defaultValue=null } = {}) {
  if (s == null) return defaultValue;
  let str = typeof s === "string" ? s : s.toString("utf8");
  if (str.charCodeAt(0) === 0xFEFF) str = str.slice(1);
  try { return JSON.parse(str); } catch (e) {
    if (!tolerant) return defaultValue;
    // very light cleanup (no heavy regex in hot path)
    let t = str.replace(/\/\/[^\n\r]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");
    // remove trailing commas in objects/arrays
    t = t.replace(/,\s*([}\]])/g, "$1");
    try { return JSON.parse(t); } catch { return defaultValue; }
  }
}

// stable stringify (sorted keys), BigInt policy: stringify as string unless disableBigIntString is true
function stableStringify(obj, { space=0, disableBigIntString=false } = {}) {
  const seen = new WeakSet();
  const replacer = (k, v) => {
    if (typeof v === "bigint") return disableBigIntString ? Number(v) : v.toString(); // safe for logs
    if (v && typeof v === "object") {
      if (seen.has(v)) return "[Circular]";
      seen.add(v);
      if (!Array.isArray(v)) {
        const out = {};
        const keys = Object.keys(v).sort();
        for (let i=0;i<keys.length;i++) out[keys[i]] = v[keys[i]];
        return out;
      }
    }
    return v;
  };
  return JSON.stringify(obj, replacer, space);
}

export default { safeJsonParse, stableStringify };
export  { safeJsonParse, stableStringify };
