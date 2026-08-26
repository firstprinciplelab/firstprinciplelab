

"use strict";import { createRequire as __createRequire } from 'node:module';
const require = __createRequire(import.meta.url);

import crypto from "node:crypto";

// moved import for crypto

function inputSize(input) {
  if (Buffer.isBuffer(input) === true) return input.length;
  if (typeof input === "string") return Buffer.byteLength(input);
  return 0;
}
function inputFingerprint(input) {
  const hash = crypto.createHash("sha256");
  if (Buffer.isBuffer(input) === true) hash.update(input); else hash.update(String(input));
  return hash.digest("hex");
}
function decodeB64(s, max) {
  if (typeof s !== "string") throw new Error("b64 expects string");
  if (/^[A-Za-z0-9+/=_-]*$/.test(s) === false) throw new Error("invalid base64");
  const b = Buffer.from(s, "base64");
  if (typeof max === "number" && b.length > max) throw new Error("base64 exceeds cap");
  return b;
}
function parseKV(str) {
  const kv = {};
  const parts = str.split(";");
  for (let i = 1; i < parts.length; i++) {
    const seg = parts[i];
    const idx = seg.indexOf("=");
    if (idx === -1) continue;
    const k = seg.slice(0, idx).trim();
    const v = seg.slice(idx + 1).trim();
    kv[k] = v;
  }
  return kv;
}
function parseSemicolonEnvelope(input) {
  const s = Buffer.isBuffer(input) === true ? input.toString("utf8") : String(input);
  if (s.startsWith("dotenv+") === false) return null;
  const headEnd = s.indexOf(";");
  const head = headEnd !== -1 ? s.slice(0, headEnd) : s;
  const algo = head.slice("dotenv+".length);
  const kv = headEnd !== -1 ? parseKV(s) : {};
  if (typeof kv.data !== "string") throw new Error("missing data");
  const env = { algo, ciphertext: decodeB64(kv.data) };
  if (kv.iv) env.iv = decodeB64(kv.iv, 64);
  if (kv.tag) env.tag = decodeB64(kv.tag, 64);
  if (kv.salt) env.salt = decodeB64(kv.salt, 256);
  if (kv.ad) env.ad = decodeB64(kv.ad, 1024);
  if (kv.keyId) env.keyId = kv.keyId;
  env.header = {};
  return env;
}
function parseUriEnvelope(input) {
  const s = Buffer.isBuffer(input) === true ? input.toString("utf8") : String(input);
  if (s.startsWith("dotenv://") === false) return null;
  const url = new URL(s);
  const scheme = url.hostname;
  const ver = url.pathname.replace(/^\/+/, "");
  const algo = `${scheme}:${ver}`;
  const iv = url.searchParams.get("iv");
  const tag = url.searchParams.get("tag");
  const data = url.searchParams.get("data");
  const salt = url.searchParams.get("salt");
  const ad = url.searchParams.get("ad");
  const keyId = url.searchParams.get("keyId");
  if (typeof data !== "string") throw new Error("missing data");
  const env = { algo, ciphertext: decodeB64(data) };
  if (iv) env.iv = decodeB64(iv, 64);
  if (tag) env.tag = decodeB64(tag, 64);
  if (salt) env.salt = decodeB64(salt, 256);
  if (ad) env.ad = decodeB64(ad, 1024);
  if (keyId) env.keyId = keyId;
  env.header = {};
  return env;
}
function parseCompactEnvelope(input) {
  const s = Buffer.isBuffer(input) === true ? input.toString("utf8") : String(input);
  const m = /^ENC\[(v\d+)\]:(.+)$/i.exec(s);
  if (m === null) return null;
  const payload = decodeB64(m[2]);
  if (payload.length < 4) throw new Error("compact payload too small");
  const hdrLen = (payload[0] << 8) | payload[1];
  if (payload.length < 2 + hdrLen) throw new Error("compact header truncated");
  const hdrBuf = payload.slice(2, 2 + hdrLen);
  const json = JSON.parse(hdrBuf.toString("utf8"));
  const rest = payload.slice(2 + hdrLen);
  if (typeof json.algo !== "string") throw new Error("compact header missing algo");
  const env = { algo: json.algo, ciphertext: rest, header: {} };
  if (typeof json.iv === "string") env.iv = decodeB64(json.iv, 64);
  if (typeof json.tag === "string") env.tag = decodeB64(json.tag, 64);
  if (typeof json.salt === "string") env.salt = decodeB64(json.salt, 256);
  if (typeof json.ad === "string") env.ad = decodeB64(json.ad, 1024);
  if (typeof json.keyId === "string") env.keyId = json.keyId;
  env.header = json.header && typeof json.header === "object" ? json.header : {};
  return env;
}
function normalizeAes(env) {
  if (!env || typeof env !== "object") throw new Error("env");
  if (!Buffer.isBuffer(env.iv) || env.iv.length !== 12) throw new Error("iv length must be 12");
  if (!Buffer.isBuffer(env.tag) || env.tag.length !== 16) throw new Error("tag length must be 16");
  return env;
}
function ctEqual(a, b) {
  if (Buffer.isBuffer(a) === false || Buffer.isBuffer(b) === false) return false;
  if (a.length !== b.length) return false;
  try { return require("node:crypto").timingSafeEqual(a, b); } catch { return false; }
}
function zeroize(buf) { if (Buffer.isBuffer(buf) === true) { buf.fill(0); } }
function ensureBuffer(key) {
  if (Buffer.isBuffer(key) === true) return key;
  if (key && typeof key.type === "string" && key.type === "secret") {
    try { return key.export(); } catch { return null; }
  }
  return null;
}
function randId() { return crypto.randomBytes(8).toString("hex"); }

export default {
  inputSize, inputFingerprint, decodeB64,
  parseSemicolonEnvelope, parseUriEnvelope, parseCompactEnvelope,
  normalizeAes, ctEqual, zeroize, ensureBuffer, randId
};
