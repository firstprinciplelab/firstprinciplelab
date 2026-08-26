"use strict";

const crypto = require("crypto");
const { AlgError, LimitError } = require("./errors");

function _buf(x) {
  return Buffer.isBuffer(x) ? x : Buffer.from(String(x || ""), "utf8");
}

async function hkdf({ hash = "sha256", ikm, salt, info, length }) {
  const len = Number(length) | 0;
  if (!(len > 0 && len <= 64)) throw new LimitError("HKDF length out of bounds");
  return await new Promise((resolve, reject) => {
    crypto.hkdf(String(hash), _buf(salt || ""), _buf(ikm), _buf(info || ""), len, (err, key) => {
      if (err) reject(new AlgError(err.message || String(err)));
      else resolve(key);
    });
  });
}

async function pbkdf2({ pass, salt, iter = 120000, hash = "sha256", length = 32 }) {
  const it = Number(iter) | 0;
  if (!(it >= 10000 && it <= 10_000_000)) throw new LimitError("PBKDF2 iter out of range");
  const len = Number(length) | 0;
  if (!(len > 0 && len <= 128)) throw new LimitError("PBKDF2 length out of bounds");
  return await new Promise((resolve, reject) => {
    crypto.pbkdf2(_buf(pass), _buf(salt), it, len, String(hash), (err, key) => {
      if (err) reject(new AlgError(err.message || String(err)));
      else resolve(key);
    });
  });
}

async function scrypt({ pass, salt, N = 16384, r = 8, p = 1, length = 32, maxmem }) {
  // Basic guardrails for scrypt
  const n = Number(N) | 0;
  if (!(n >= 2 ** 14 && n <= 2 ** 20)) throw new LimitError("scrypt N out of range");
  const rr = Number(r) | 0, pp = Number(p) | 0;
  if (!(rr >= 1 && rr <= 16)) throw new LimitError("scrypt r out of range");
  if (!(pp >= 1 && pp <= 16)) throw new LimitError("scrypt p out of range");
  const len = Number(length) | 0;
  if (!(len > 0 && len <= 128)) throw new LimitError("scrypt length out of bounds");
  return await new Promise((resolve, reject) => {
    crypto.scrypt(_buf(pass), _buf(salt), len, { N: n, r: rr, p: pp, maxmem }, (err, key) => {
      if (err) reject(new AlgError(err.message || String(err)));
      else resolve(key);
    });
  });
}

module.exports = { hkdf, pbkdf2, scrypt };


