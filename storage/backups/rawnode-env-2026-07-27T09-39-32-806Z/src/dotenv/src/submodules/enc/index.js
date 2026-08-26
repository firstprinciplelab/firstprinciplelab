

"use strict";
import crypto from "crypto";
import fs from "fs/promises";
import { err, CODES } from "../errors/index.js";

// moved import for crypto// moved import for fs// moved import for { err, CODES }

// File format:
// magic: 8 bytes "RNDENV\0"
// u32 JSON header length (big endian)
// header JSON: {"alg":"aes-256-gcm","iv":"...hex","salt":"...hex","tag":"...hex"}
// ciphertext bytes
const MAGIC = Buffer.from("RNDENV\0","utf8");

async function decryptFile(filePath, opts) {
  const b = await fs.readFile(filePath);
  if (b.length < 8) throw err(CODES.DECRYPT_FAIL, "Invalid .env.enc");

  if (Buffer.compare(b.slice(0, 8), MAGIC) !== 0) throw err(CODES.DECRYPT_FAIL, "Bad magic");
  const hdrLen = b.readUInt32BE(8);
  const jsonStart = 12;
  const jsonEnd = jsonStart + hdrLen;
  const header = JSON.parse(b.slice(jsonStart, jsonEnd).toString("utf8"));
  const { alg, iv, salt, tag } = header;

  const ivBuf = Buffer.from(iv, "hex");
  const tagBuf = Buffer.from(tag, "hex");
  const ct = b.slice(jsonEnd);

  const keyBuf = await deriveKey(opts);
  return decrypt(ct, keyBuf, ivBuf, tagBuf, alg || "aes-256-gcm");
}

async function deriveKey(opts) {
  if (opts && opts.key) {
    if (Buffer.isBuffer(opts.key)) return opts.key;
    const k = Buffer.from(opts.key);
    if (k.length !== 32) throw err(CODES.DECRYPT_MISSING_KEY, "key must be 32 bytes for AES-256-GCM");
    return k;
  }
  if (opts && opts.passphrase) {
    const salt = opts.salt ? Buffer.from(opts.salt, "hex") : crypto.randomBytes(16); // if header has salt, we still need it for KDF
    // If salt in header, we re-derive with that; if not supplied via opts, header.salt should be used by caller
    const s = opts.headerSaltHex ? Buffer.from(opts.headerSaltHex, "hex") : salt;
    return new Promise((resolve, reject) => {
      crypto.scrypt(String(opts.passphrase), s, 32, (e, key) => {
        if (e) reject(e); else resolve(key);
      });
    });
  }
  throw err(CODES.DECRYPT_MISSING_KEY, "Missing decrypt key or passphrase");
}

function decrypt(ct, key, iv, tag, alg) {
  const decipher = crypto.createDecipheriv(alg, key, iv, { authTagLength: 16 });
  decipher.setAuthTag(tag);
  const out = Buffer.concat([decipher.update(ct), decipher.final()]);
  return out.toString("utf8");
}

export default { decryptFile };
export { decryptFile };
