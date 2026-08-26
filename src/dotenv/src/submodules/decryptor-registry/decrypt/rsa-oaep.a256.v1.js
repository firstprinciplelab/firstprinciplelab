
"use strict";import crypto from "node:crypto";
import Util from "./utils/index.js";
import Errors from "./errors/index.js";

// moved import for crypto// moved import for Util// moved import for Errors

const rsaHybrid = {
  name: "rsa-oaep:a256",
  version: "v1",
  schemes: ["rsa-oaep"],

  canParse(input) {
    const s = Buffer.isBuffer(input) === true ? input.toString("utf8") : String(input);
    if (s.startsWith("dotenv+rsa-oaep:a256:v1") === true) return true;
    if (s.startsWith("dotenv://rsa-oaep/") === true) return true;
    if (s.startsWith("ENC[") === true) {
      try {
        const env = Util.parseCompactEnvelope(s);
        return env !== null && env.algo === "rsa-oaep:a256:v1";
      } catch { return false; }
    }
    return false;
  },

  parse(input) {
    const s = Buffer.isBuffer(input) === true ? input.toString("utf8") : String(input);
    let env = null;
    if (s.startsWith("dotenv://rsa-oaep/") === true) {
      env = Util.parseUriEnvelope(s);
      env.algo = "rsa-oaep:a256:v1";
      const url = new URL(s);
      const cek = url.searchParams.get("cek");
      if (typeof cek !== "string") throw new Errors.ParseError("FORMAT", "missing cek");
      env.header = env.header || {};
      env.header.cek = cek;
    } else if (s.startsWith("ENC[") === true) {
      env = Util.parseCompactEnvelope(s);
      if (env.algo !== "rsa-oaep:a256:v1") throw new Errors.ParseError("FORMAT", "algo mismatch");
      if (!env.header || typeof env.header.cek !== "string") throw new Errors.ParseError("FORMAT", "missing cek");
    } else {
      if (s.startsWith("dotenv+rsa-oaep:a256:v1") === false) throw new Errors.ParseError("FORMAT", "Unrecognized RSA envelope");
      const headEnd = s.indexOf(";");
      const kv = (function parseKV(str) {
        const obj = {};
        const parts = str.split(";");
        for (let i = 1; i < parts.length; i++) {
          const seg = parts[i];
          const idx = seg.indexOf("=");
          if (idx === -1) continue;
          const k = seg.slice(0, idx).trim();
          const v = seg.slice(idx + 1).trim();
          obj[k] = v;
        }
        return obj;
      })(s);
      const cek = kv.cek;
      if (typeof kv.data !== "string" || typeof cek !== "string") throw new Errors.ParseError("FORMAT", "missing data or cek");
      env = { algo: "rsa-oaep:a256:v1", ciphertext: Util.decodeB64(kv.data) };
      if (kv.iv) env.iv = Util.decodeB64(kv.iv, 64);
      if (kv.tag) env.tag = Util.decodeB64(kv.tag, 64);
      env.header = { cek };
      if (typeof kv.keyId === "string") env.keyId = kv.keyId;

    }
    if (!Buffer.isBuffer(env.iv) || !Buffer.isBuffer(env.tag)) throw new Errors.ParseError("FORMAT", "iv/tag missing");
    return env;
  },

  normalize(env) { return Util.normalizeAes(env); },

  async decrypt(env, key, opts) {
    try {
      const cekB64 = env.header && env.header.cek;
      const wrapped = Util.decodeB64(cekB64);
      const cek = crypto.privateDecrypt(
        { key, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" },
        wrapped
      );
      const secret = crypto.createSecretKey(cek);
      const dec = crypto.createDecipheriv("aes-256-gcm", secret, env.iv);
      if (Buffer.isBuffer(env.ad) === true) dec.setAAD(env.ad);
      dec.setAuthTag(env.tag);
      const out1 = dec.update(env.ciphertext);
      const out2 = dec.final();
      cek.fill(0);
      return Buffer.concat([out1, out2], out1.length + out2.length);
    } catch (e) {
      throw (e instanceof Errors.BaseError) ? e : new Errors.DecryptError("HYBRID", e && e.message ? e.message : "hybrid decrypt failed");
    }
  },

  stream(env, key, opts) {
    const cekB64 = env.header && env.header.cek;
    const wrapped = Util.decodeB64(cekB64);
    const cek = crypto.privateDecrypt(
      { key, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" },
      wrapped
    );
    const secret = crypto.createSecretKey(cek);
    const dec = crypto.createDecipheriv("aes-256-gcm", secret, env.iv);
    if (Buffer.isBuffer(env.ad) === true) dec.setAAD(env.ad);
    dec.setAuthTag(env.tag);
    cek.fill(0);
    return dec;
  }
};
export default rsaHybrid;

