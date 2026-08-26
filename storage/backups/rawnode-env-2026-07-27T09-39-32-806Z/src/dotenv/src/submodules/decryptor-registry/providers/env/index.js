

"use strict";import crypto from "node:crypto";

// moved import for crypto

function decodeKey(str) {
  if (typeof str !== "string") throw new Error("env key not set");
  let s = str.trim();
  if (s.startsWith("hex:") === true) return Buffer.from(s.slice(4), "hex");
  if (s.startsWith("base64:") === true) return Buffer.from(s.slice(7), "base64");
  if (s.includes("-----BEGIN") === true) return crypto.createPrivateKey(s); // PEM for RSA
  const b = Buffer.from(s, "base64");
  if (b.length === 32) return crypto.createSecretKey(b);
  return b;
}

const EnvProvider = {
  name: "env",
  schemes: ["aesgcm", "rsa-oaep"],
  ttlMs: 300000,
  async getKey(hint) {
    let envVar = "DOTENV_KEY";
    if (typeof hint === "string" && hint.length > 0) envVar = hint;
    else if (hint && typeof hint.envVar === "string" && hint.envVar.length > 0) envVar = hint.envVar;
    const val = process.env[envVar];
    if (typeof val !== "string" || val.length === 0) throw new Error(`Missing env var ${envVar}`);
    return decodeKey(val);
  },
  fingerprint(key) {
    try {
      if (key && typeof key.type === "string") {
        if (key.type === "secret") {
          const raw = key.export(); const h = crypto.createHash("sha256").update(raw).digest("hex"); raw.fill(0); return h;
        }
        if (key.type === "private") {
          const der = key.export({ format: "der", type: "pkcs8" }); const h = crypto.createHash("sha256").update(der).digest("hex"); der.fill(0); return h;
        }
      }
      const buf = Buffer.isBuffer(key) ? key : Buffer.from(String(key));
      return crypto.createHash("sha256").update(buf).digest("hex");
    } catch { return "unknown"; }
  }
};
export default EnvProvider;
