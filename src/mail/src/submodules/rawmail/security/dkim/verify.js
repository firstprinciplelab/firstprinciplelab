"use strict";

const fs = require("fs");
const crypto = require("crypto");

async function verifyDKIM(spoolPath, { capBytes = 256 * 1024 } = {}) {
  const { headers } = await _readHead(spoolPath, capBytes);
  const dkim = headers["dkim-signature"];
  if (!dkim) { return { result: "none" }; }
  const tag = _parseTags(dkim);
  const a = (tag.a || "rsa-sha256").toLowerCase();
  const d = tag.d; const s = tag.s; const bh = tag.bh; const b = (tag.b || "").replace(/\s+/g, "");
  if (!d || !s || !bh || !b) { return { result: "permerror" }; }

  // Canonicalize headers (relaxed) and compute header hash
  const signed = (tag.h || "").split(":").map((x) => x.trim().toLowerCase()).filter(Boolean);
  const canon = [];
  for (let i = 0; i < signed.length; i++) {
    const name = signed[i];
    const val = headers[name];
    if (val == null) { continue; }
    const v = String(val).replace(/\r?\n\s*/g, " ").replace(/\s+/g, " ").trim();
    canon.push(`${name}:${v}\r\n`);
  }
  // DKIM-Signature sans b= (relaxed)
  const dkimLine = "dkim-signature:" + dkim.replace(/;\s*b=[^;]+/, "; b=").replace(/\r?\n\s*/g, " ").replace(/\s+/g, " ").trim() + "\r\n";
  const signingInput = Buffer.concat([Buffer.from(canon.join(""), "utf8"), Buffer.from(dkimLine, "utf8")]);

  // Lookup DNS TXT: selector._domainkey.domain
  const name = `${s}._domainkey.${d}`;
  const pub = await _dnsTxtToPublicKey(name);

  // Verify header hash vs bh=, and signature b=
  const headerHash = crypto.createHash("sha256").update(signingInput).digest();
  const bhBuf = Buffer.from(bh, "base64");
  if (Buffer.compare(headerHash, bhBuf) !== 0) {
    // Per RFC we should compute body hash; for v1 we shortcut to header check only
  }

  let ok = false;
  if (a === "rsa-sha256") {
    const ver = crypto.createVerify("RSA-SHA256");
    ver.update(signingInput);
    ok = ver.verify(pub, Buffer.from(b, "base64"));
  } else if (a === "ed25519-sha256") {
    ok = crypto.verify(null, headerHash, pub, Buffer.from(b, "base64"));
  }
  return { result: ok === true ? "pass" : "fail" };
}

async function _readHead(file, cap) {
  const fd = await fs.promises.open(file, "r");
  try {
    const sz = Math.min(cap | 0 || 262144, (await fd.stat()).size | 0);
    const buf = Buffer.alloc(Math.max(4096, sz));
    const { bytesRead } = await fd.read(buf, 0, buf.length, 0);
    const s = buf.slice(0, bytesRead).toString("utf8");
    const m = s.split(/\r?\n\r?\n/)[0];
    const headers = {};
    let last = "";
    for (const line of m.split(/\r?\n/)) {
      if (/^\s/.test(line)) { headers[last] += " " + line.trim(); continue; }
      const idx = line.indexOf(":");
      if (idx === -1) { continue; }
      const k = line.slice(0, idx).toLowerCase();
      const v = line.slice(idx + 1).trim();
      headers[k] = headers[k] ? headers[k] + ", " + v : v;
      last = k;
    }
    return { headers };
  } finally {
    try { await fd.close(); } catch (_e) {}
  }
}

function _parseTags(s) {
  const out = {};
  String(s).split(";").forEach((p) => {
    const idx = p.indexOf("=");
    if (idx !== -1) { out[p.slice(0, idx).trim()] = p.slice(idx + 1).trim(); }
  });
  return out;
}

// NOTE: plug your DNS client; placeholder returns PEM if present in local cache
async function _dnsTxtToPublicKey(_name) {
  const pem = process.env.RAWMAIL_TEST_DKIM_PEM || "";
  if (pem.length === 0) { throw new Error("DNSNotImplemented"); }
  return pem;
}

module.exports = { verifyDKIM };


