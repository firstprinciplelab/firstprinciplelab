"use strict";

const crypto = require("crypto");

function base64url(bufOrStr) {
  const b = Buffer.isBuffer(bufOrStr) ? bufOrStr : Buffer.from(String(bufOrStr), "utf8");
  return b.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function fromBase64url(s) {
  const pad = s.length % 4 ? "=".repeat(4 - (s.length % 4)) : "";
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + pad;
  return Buffer.from(b64, "base64");
}

function randomBytes(n) {
  return crypto.randomBytes(Math.max(1, n | 0));
}
function randomToken(n, encoding) {
  const buf = randomBytes(Math.max(1, n | 0));
  if (encoding === "hex") return buf.toString("hex");
  if (encoding === "base64") return buf.toString("base64");
  return base64url(buf);
}

// ULID: Crockford Base32, 48-bit time + 80-bit randomness
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
function _encodeBase32(bytes) {
  // bytes: Buffer
  let bits = 0, value = 0, output = "";
  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      output += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += ALPHABET[(value << (5 - bits)) & 31];
  return output;
}
function ulid(dateMs) {
  const time = Buffer.allocUnsafe(6);
  const t = Math.max(0, (dateMs == null ? Date.now() : Number(dateMs)) | 0);
  time.writeUIntBE(t, 0, 6);
  const rnd = randomBytes(10);
  const enc = _encodeBase32(Buffer.concat([time, rnd]));
  return enc.slice(0, 26); // ULID length
}

function uuidv4() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = randomBytes(16);
  b[6] = (b[6] & 0x0f) | 0x40; // version 4
  b[8] = (b[8] & 0x3f) | 0x80; // variant
  const hex = b.toString("hex");
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
}

module.exports = {
  base64url,
  fromBase64url,
  randomBytes,
  randomToken,
  ulid,
  uuidv4,
};


