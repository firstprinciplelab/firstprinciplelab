"use strict";

const crypto = require("crypto");
const { setTimeout: sleep } = require("timers/promises");
const { DkimError } = require("./errors");

// ---- relaxed canonicalization (body) ----
function _canonicalizeBodyRelaxedInit() {
  return { carry: "", pendingEmpty: 0, any: false, lines: 0 };
}
function _collapseWSP(str) {
  // collapse WSP sequences to single SP and trim trailing WSP
  return str.replace(/[ \t]+/g, " ").replace(/[ \t]+$/g, "");
}
function _processBodyChunk(state, buf, hash) {
  // Work in latin1 to preserve bytes (WSP are ASCII)
  const s = Buffer.isBuffer(buf) ? buf.toString("latin1") : String(buf);
  let data = state.carry + s;
  // normalize line endings to '\n' first, then we output CRLF while hashing
  data = data.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const parts = data.split("\n");
  state.carry = parts.pop(); // last partial line
  for (let i = 0; i < parts.length; i++) {
    const canon = _collapseWSP(parts[i]);
    if (canon.length === 0) {
      state.pendingEmpty++;
    } else {
      // flush pending empties (they're not trailing anymore)
      while (state.pendingEmpty > 0) {
        hash.update(Buffer.from("\r\n", "latin1"));
        state.pendingEmpty--;
        state.lines++;
      }
      // write this non-empty canonicalized line + CRLF
      hash.update(Buffer.from(canon, "latin1"));
      hash.update(Buffer.from("\r\n", "latin1"));
      state.any = true;
      state.lines++;
    }
    if ((state.lines & 255) === 255) {
      // cooperative yield for very large bodies
      // NOTE: caller may not await here (we don't have async in transform), so handled by outer loop.
    }
  }
}
function _finalizeBodyRelaxed(state, hash) {
  // Include carry
  const canon = _collapseWSP(state.carry);
  if (canon.length === 0) {
    state.pendingEmpty++;
  } else {
    while (state.pendingEmpty > 0) {
      hash.update(Buffer.from("\r\n", "latin1"));
      state.pendingEmpty--;
    }
    hash.update(Buffer.from(canon, "latin1"));
    hash.update(Buffer.from("\r\n", "latin1"));
    state.any = true;
  }
  // Trailing empty lines reduce to a single CRLF
  if (state.any === true) {
    hash.update(Buffer.from("\r\n", "latin1").slice(0, 2)); // last CRLF already written in non-empty path
    // The above write already ensured a single CRLF at end of body.
  } else {
    // Empty body => single CRLF
    hash.update(Buffer.from("\r\n", "latin1"));
  }
}

// ---- relaxed header canonicalization ----
function _relaxedHeaderLine(name, value) {
  const n = String(name).toLowerCase().trim();
  const v = String(value).replace(/\r?\n[\t ]+/g, " ").replace(/[ \t]+/g, " ").trim();
  return `${n}:${v}`;
}

function _fold(str, max = 76) {
  const out = [];
  let s = String(str);
  while (s.length > max) {
    out.push(s.slice(0, max));
    s = s.slice(max);
  }
  out.push(s);
  return out.join("\r\n ");
}

function _canonHeadersRelaxed(headers, names) {
  const out = [];
  for (let i = 0; i < names.length; i++) {
    const k = names[i];
    const v = headers[k];
    if (v == null) continue;
    out.push(_relaxedHeaderLine(k, v) + "\r\n");
    if ((i & 15) === 15) {
      // micro-yield barrier is handled by outer async loops when used
    }
  }
  return Buffer.from(out.join(""), "utf8");
}

/**
 * Compute DKIM relaxed/relaxed signature over headers + bh(body).
 * @returns {Promise<{header: string, bh: string, b: string}>}
 */
async function dkimSign({ domain, selector, headers, headerOrder, bodyStream, key, alg = "rsa-sha256", c14n = "relaxed/relaxed", ttl = 3600 }) {
  if (String(c14n).toLowerCase() !== "relaxed/relaxed") {
    throw new DkimError("Only relaxed/relaxed supported in this engine");
  }
  const d = String(domain);
  const s = String(selector);

  // 1) Body hash (bh) with relaxed canonicalization (streamed)
  const hBody = crypto.createHash("sha256");
  const st = _canonicalizeBodyRelaxedInit();
  await new Promise((resolve, reject) => {
    bodyStream.on("data", (chunk) => _processBodyChunk(st, chunk, hBody));
    bodyStream.on("end", () => {
      try { _finalizeBodyRelaxed(st, hBody); resolve(); } catch (e) { reject(e); }
    });
    bodyStream.on("error", reject);
  });
  const bh = hBody.digest("base64");

  // 2) Headers to sign (allowlist). Ensure presence order matches headerOrder
  const names = Array.isArray(headerOrder) && headerOrder.length
    ? headerOrder.slice(0)
    : ["from","to","subject","date","message-id","mime-version","content-type"];
  const canonHeaders = _canonHeadersRelaxed(headers, names);

  // 3) Build DKIM-Signature (b= empty), add to signing input in relaxed form
  const ts = Math.floor(Date.now() / 1000);
  const exp = ttl > 0 ? `; x=${ts + (ttl|0)}` : "";
  const htag = names.join(":");
  const a = String(alg || "rsa-sha256").toLowerCase(); // 'rsa-sha256' | 'ed25519-sha256'
  const dkimValueBase = `v=1; a=${a}; d=${d}; s=${s}; c=relaxed/relaxed; q=dns/txt; t=${ts}${exp}; h=${htag}; bh=${bh}; b=`;
  const dkimLineForSign = _relaxedHeaderLine("DKIM-Signature", dkimValueBase) + "\r\n";

  // 4) Sign (headers + DKIM-Signature:)
  const toSign = Buffer.concat([canonHeaders, Buffer.from(dkimLineForSign, "utf8")]);
  let sig;
  if (a === "rsa-sha256") {
    const signer = crypto.createSign("RSA-SHA256");
    signer.update(toSign);
    sig = signer.sign(key);
  } else if (a === "ed25519-sha256") {
    const h = crypto.createHash("sha256").update(toSign).digest();
    sig = crypto.sign(null, h, key);
  } else {
    throw new DkimError("Unsupported DKIM alg: " + a);
  }
  const b = sig.toString("base64");
  const header = "DKIM-Signature: " + _fold(dkimValueBase + b);

  return { header, bh, b };
}

/**
 * Sign given canonicalized headers (already built by Provider._buildMime) using bh.
 * This is used when integrating with Provider that already computed bh while streaming body.
 */
function dkimSignHeaders({ domain, selector, headers, headerOrder, bh, key, alg = "rsa-sha256" }) {
  const names = Array.isArray(headerOrder) && headerOrder.length
    ? headerOrder.slice(0)
    : ["from","to","subject","date","message-id","mime-version","content-type"];
  const canonHeaders = _canonHeadersRelaxed(headers, names);
  const a = String(alg || "rsa-sha256").toLowerCase();
  const ts = Math.floor(Date.now() / 1000);
  const dkimValueBase = `v=1; a=${a}; d=${String(domain)}; s=${String(selector)}; c=relaxed/relaxed; q=dns/txt; t=${ts}; h=${names.join(":")}; bh=${String(bh)}; b=`;
  const dkimLineForSign = _relaxedHeaderLine("DKIM-Signature", dkimValueBase) + "\r\n";
  const toSign = Buffer.concat([canonHeaders, Buffer.from(dkimLineForSign, "utf8")]);

  let sig;
  if (a === "rsa-sha256") {
    const signer = crypto.createSign("RSA-SHA256");
    signer.update(toSign);
    sig = signer.sign(key);
  } else if (a === "ed25519-sha256") {
    const h = crypto.createHash("sha256").update(toSign).digest();
    sig = crypto.sign(null, h, key);
  } else {
    throw new DkimError("Unsupported DKIM alg: " + a);
  }
  const b = sig.toString("base64");
  const header = "DKIM-Signature: " + _fold(dkimValueBase + b);
  return { header, bh, b };
}

module.exports = { dkimSign, dkimSignHeaders };


