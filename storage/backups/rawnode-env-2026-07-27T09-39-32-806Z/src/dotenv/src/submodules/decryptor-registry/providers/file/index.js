

"use strict";import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

// moved import for fs// moved import for path// moved import for crypto

function createFileProvider(opts) {
  const options = opts || {};
  const roots = Array.isArray(options.roots) ? options.roots.slice(0) : [process.cwd()];
  const sizeCap = typeof options.sizeCap === "number" ? options.sizeCap : 1024 * 1024;

  function isAllowed(p) {
    const rp = path.resolve(p);
    for (const r of roots) {
      const rr = path.resolve(r);
      if (rp.startsWith(rr + path.sep) === true || rp === rr) return true;
    }
    return false;
  }

  return {
    name: "file",
    schemes: ["aesgcm", "rsa-oaep"],
    ttlMs: 300000,
    async getKey(hint) {
      if (typeof hint !== "string") throw new Error("file provider requires path hint");
      const file = path.resolve(hint);
      if (isAllowed(file) === false) throw new Error("access denied");
      const st = await fs.promises.stat(file);
      if (st.isFile() === false) throw new Error("not a file");
      if (st.size > sizeCap) throw new Error("file too large");
      const data = await fs.promises.readFile(file);
      const s = data.toString("utf8").trim();
      if (s.includes("-----BEGIN") === true) return crypto.createPrivateKey(s);
      const b = Buffer.from(s, "base64");
      if (b.length === 32) return crypto.createSecretKey(b);
      return b;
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
}
export default createFileProvider;
