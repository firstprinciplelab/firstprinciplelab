
"use strict";
import crypto from "node:crypto";

// moved import for crypto
const store = new Map();

const MemoryProvider = {
  name: "memory",
  schemes: ["aesgcm", "rsa-oaep"],
  ttlMs: 300000,
  set(id, key) { store.set(id, key); },
  delete(id) { return store.delete(id); },
  async getKey(hint) {
    const id = typeof hint === "string" ? hint : (hint && hint.id);
    if (typeof id !== "string") throw new Error("memory provider requires id hint");
    if (store.has(id) === false) throw new Error("key not found in memory");
    return store.get(id);
  },
  fingerprint(key) {
    try {
      if (key && typeof key.type === "string") {
        if (key.type === "secret") { const raw = key.export(); const h = crypto.createHash("sha256").update(raw).digest("hex"); raw.fill(0); return h; }
        if (key.type === "private") { const der = key.export({ format: "der", type: "pkcs8" }); const h = crypto.createHash("sha256").update(der).digest("hex"); der.fill(0); return h; }
      }
      const buf = Buffer.isBuffer(key) ? key : Buffer.from(String(key));
      return crypto.createHash("sha256").update(buf).digest("hex");
    } catch { return "unknown"; }
  }
};
export default MemoryProvider;
