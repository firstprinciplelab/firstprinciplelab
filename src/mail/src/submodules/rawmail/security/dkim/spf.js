"use strict";

const dns = require("dns");

async function evaluateSPF(ip, helo, mailFrom) {
  // Simplified SPF: only v=spf1 mechanisms ip4, ip6, a, mx, include (limited depth)
  const domain = (String(mailFrom).split("@")[1] || String(helo || "")).toLowerCase();
  if (!domain) { return { result: "neutral", domain: "" }; }
  const rec = await _resolveTxt(`_spf.${domain}`).catch(() => []).then((a) => a.length ? a : _resolveTxt(domain).catch(() => []));
  const spf = rec.find((t) => /^v=spf1\s/i.test(t)) || "";
  if (spf.length === 0) { return { result: "none", domain }; }
  const ok = await _evaluateMechanisms(spf, ip, domain, 3);
  return { result: ok ? "pass" : "fail", domain };
}

async function _evaluateMechanisms(spf, ip, domain, depth) {
  if ((depth | 0) <= 0) { return false; }
  const parts = spf.split(/\s+/).slice(1);
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (p === "all") { return false; }
    if (p.startsWith("ip4:") || p.startsWith("ip6:")) { /* TODO: CIDR match */ continue; }
    if (p.startsWith("a")) { /* TODO: a/AAAA match */ continue; }
    if (p.startsWith("mx")) { /* TODO: resolve MX & match */ continue; }
    if (p.startsWith("include:")) {
      const child = p.slice("include:".length);
      const rec = await _resolveTxt(child).catch(() => []);
      const ch = rec.find((t) => /^v=spf1\s/i.test(t)) || "";
      if (ch.length && await _evaluateMechanisms(ch, ip, child, depth - 1)) { return true; }
    }
  }
  return false;
}

async function _resolveTxt(name) {
  return await new Promise((resolve, reject) => dns.resolveTxt(String(name), (e, a) => e ? reject(e) : resolve(a.map((v) => v.join("")).filter(Boolean))));
}

module.exports = { evaluateSPF };


