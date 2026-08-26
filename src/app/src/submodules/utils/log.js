import { stableStringify } from "./json.js";

"use strict";// moved import for { stableStringify }

function create({ redact = ["authorization","cookie","set-cookie","password","token"], stream = process.stdout } = {}) {
  const rset = new Set(redact.map(x => String(x).toLowerCase()));
  const red = (obj) => {
    if (!obj || typeof obj !== "object") return obj;
    const out = Array.isArray(obj) ? [] : {};
    for (const k of Object.keys(obj)) {
      const v = obj[k];
      if (rset.has(k.toLowerCase())) out[k] = "[REDACTED]";
      else if (v && typeof v === "object") out[k] = red(v);
      else out[k] = v;
    }
    return out;
  };
  function write(level, msg, meta) {
    const rec = { level, msg, time: Date.now(), ...red(meta) };
    stream.write(stableStringify(rec) + "\n");
  }
  return {
    info: (msg, meta={}) => write("info", msg, meta),
    warn: (msg, meta={}) => write("warn", msg, meta),
    error: (msg, meta={}) => write("error", msg, meta),
    debug: (msg, meta={}) => write("debug", msg, meta),
  };
}

export { create };
export default  create ;
