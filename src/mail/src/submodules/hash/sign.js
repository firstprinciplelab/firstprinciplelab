"use strict";

const crypto = require("crypto");
const { SignError, VerifyError } = require("./errors");

function _buf(data) {
  if (Buffer.isBuffer(data)) return data;
  if (typeof data === "string") return Buffer.from(data, "utf8");
  throw new TypeError("data must be Buffer or string");
}

function timingSafeEqual(a, b) {
  const A = Buffer.isBuffer(a) ? a : _buf(a);
  const B = Buffer.isBuffer(b) ? b : _buf(b);
  if (A.length !== B.length) return false;
  try {
    return crypto.timingSafeEqual(A, B);
  } catch {
    return false;
  }
}

function sign({ alg, key, data, saltLength = 32 }) {
  try {
    const payload = _buf(data);
    const a = String(alg || "rsa-pss").toLowerCase();
    if (a === "rsa-pss") {
      const s = crypto.createSign("RSA-SHA256");
      s.update(payload);
      return s.sign({ key, padding: crypto.constants.RSA_PKCS1_PSS_PADDING, saltLength });
    }
    if (a === "rsa-sha256") {
      const s = crypto.createSign("RSA-SHA256");
      s.update(payload);
      return s.sign({ key, padding: crypto.constants.RSA_PKCS1_PADDING });
    }
    if (a === "ed25519" || a === "ed25519-sha256") {
      // For Ed25519, Node uses pure-EdDSA with null algorithm
      const digest = a === "ed25519-sha256" ? crypto.createHash("sha256").update(payload).digest() : payload;
      return crypto.sign(null, digest, key);
    }
    throw new SignError("Unsupported sign alg: " + a);
  } catch (e) {
    if (!(e instanceof SignError)) throw new SignError(e.message || String(e));
    throw e;
  }
}

function verify({ alg, key, data, sig, saltLength = 32 }) {
  try {
    const payload = _buf(data);
    const a = String(alg || "rsa-pss").toLowerCase();
    if (a === "rsa-pss") {
      const v = crypto.createVerify("RSA-SHA256");
      v.update(payload);
      return v.verify({ key, padding: crypto.constants.RSA_PKCS1_PSS_PADDING, saltLength }, sig);
    }
    if (a === "rsa-sha256") {
      const v = crypto.createVerify("RSA-SHA256");
      v.update(payload);
      return v.verify({ key, padding: crypto.constants.RSA_PKCS1_PADDING }, sig);
    }
    if (a === "ed25519" || a === "ed25519-sha256") {
      const digest = a === "ed25519-sha256" ? crypto.createHash("sha256").update(payload).digest() : payload;
      return crypto.verify(null, digest, key, sig);
    }
    throw new VerifyError("Unsupported verify alg: " + a);
  } catch (e) {
    if (!(e instanceof VerifyError)) throw new VerifyError(e.message || String(e));
    throw e;
  }
}

module.exports = { sign, verify, timingSafeEqual };


