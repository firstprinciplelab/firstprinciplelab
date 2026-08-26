"use strict";

import crypto from "node:crypto";
import { promisify } from "node:util";
import Util from "./utils/index.js";
import Errors from "./errors/index.js";

const scryptAsync = promisify(crypto.scrypt);

const aesgcm = {
  name: "aesgcm",
  version: "v1",
  schemes: ["aesgcm", "passphrase"],

  canParse(input) {
    const s = Buffer.isBuffer(input) === true ? input.toString("utf8") : String(input);
    if (s.startsWith("dotenv+aesgcm:v1") === true) return true;
    if (s.startsWith("dotenv://aesgcm/") === true) return true;
    if (s.startsWith("ENC[") === true) {
      try {
        const env = Util.parseCompactEnvelope(input);
        return env !== null && env.algo === "aesgcm:v1";
      } catch {
        return false;
      }
    }
    return false;
  },

  parse(input) {
    const s = Buffer.isBuffer(input) === true ? input.toString("utf8") : String(input);
    let env = null;
    if (s.startsWith("dotenv+aesgcm:v1") === true) env = Util.parseSemicolonEnvelope(s);
    else if (s.startsWith("dotenv://aesgcm/") === true) env = Util.parseUriEnvelope(s);
    else if (s.startsWith("ENC[") === true) env = Util.parseCompactEnvelope(s);
    if (env === null) throw new Errors.ParseError("FORMAT", "Unrecognized AES-GCM envelope format");
    env.algo = "aesgcm:v1";
    return env;
  },

  normalize(env) {
    return Util.normalizeAes(env);
  },

  async decrypt(env, key, opts) {
    try {
      const kbuf = Util.ensureBuffer(key);
      if (kbuf === null) throw new Errors.DecryptError("KEYTYPE", "Invalid AES key");
      if (kbuf.length !== 32) throw new Errors.DecryptError("KEYLEN", "AES-256-GCM requires a 32-byte key");
      const dec = crypto.createDecipheriv("aes-256-gcm", kbuf, env.iv);
      if (Buffer.isBuffer(env.ad) === true) dec.setAAD(env.ad);
      dec.setAuthTag(env.tag);
      const out1 = dec.update(env.ciphertext);
      const out2 = dec.final();
      return Buffer.concat([out1, out2], out1.length + out2.length);
    } catch (e) {
      throw e instanceof Errors.BaseError ? e : new Errors.DecryptError("AESGCM", e && e.message ? e.message : "decrypt failed");
    }
  },

  stream(env, key, opts) {
    const kbuf = Util.ensureBuffer(key);
    if (kbuf === null) throw new Errors.DecryptError("KEYTYPE", "Invalid AES key");
    if (kbuf.length !== 32) throw new Errors.DecryptError("KEYLEN", "AES-256-GCM requires a 32-byte key");
    const dec = crypto.createDecipheriv("aes-256-gcm", kbuf, env.iv);
    if (Buffer.isBuffer(env.ad) === true) dec.setAAD(env.ad);
    dec.setAuthTag(env.tag);
    return dec;
  },

  async deriveKey(env, secret, opts = {}) {
    const secretBuf = Util.ensureBuffer(secret) || (Buffer.isBuffer(secret) === true ? secret : Buffer.from(String(secret ?? "")));
    if (Buffer.isBuffer(env.salt) === false) return secret;

    const cache = opts && opts.cacheStore;
    const params = {
      N: Number(opts.scryptN || opts.N || env.header?.scryptN || 16384),
      r: Number(opts.scryptR || opts.r || env.header?.scryptR || 8),
      p: Number(opts.scryptP || opts.p || env.header?.scryptP || 1),
      keylen: Number(opts.keylen || env.header?.keylen || 32),
      maxmem: Number(opts.maxmem || env.header?.maxmem || 64 * 1024 * 1024),
    };

    const cacheKey = "scrypt:" + crypto.createHash("sha256")
      .update(secretBuf)
      .update(env.salt)
      .update(JSON.stringify(params))
      .digest("hex");

    if (cache && typeof cache.get === "function") {
      const cached = cache.get(cacheKey);
      if (cached !== undefined) return cached;
    }

    let dk;
    try {
      dk = await scryptAsync(secretBuf, env.salt, params.keylen, {
        N: params.N,
        r: params.r,
        p: params.p,
        maxmem: params.maxmem,
      });
    } catch (e) {
      throw new Errors.DecryptError("KDF", e && e.message ? e.message : "scrypt failed");
    }

    const keyObj = crypto.createSecretKey(dk);
    if (cache && typeof cache.set === "function") cache.set(cacheKey, keyObj);
    return keyObj;
  },
};

export default aesgcm;

