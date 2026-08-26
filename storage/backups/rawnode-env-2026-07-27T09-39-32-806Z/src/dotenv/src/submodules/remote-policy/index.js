
"use strict";

import dns from "node:dns/promises";
import net from "node:net";

function asArray(value) {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
}

function wildcardToRegExp(pattern) {
  const escaped = String(pattern)
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, ".*");
  return new RegExp(`^${escaped}$`);
}

function matchesAny(value, patterns) {
  const list = asArray(patterns).filter(Boolean);
  if (list.length === 0) return false;
  return list.some((pattern) => {
    if (pattern instanceof RegExp) return pattern.test(value);
    return wildcardToRegExp(pattern).test(value);
  });
}

function isLoopbackHost(hostname) {
  const h = String(hostname || "").toLowerCase();
  return h === "localhost" || h === "127.0.0.1" || h === "::1";
}

function isPrivateIp(ip) {
  const version = net.isIP(ip);
  if (version === 4) {
    const parts = ip.split(".").map((x) => Number(x));
    const [a, b] = parts;
    return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254) || a === 0;
  }

  if (version === 6) {
    const s = ip.toLowerCase();
    return s === "::1" || s.startsWith("fc") || s.startsWith("fd") || s.startsWith("fe80:") || s === "::";
  }

  return false;
}

async function resolveHost(hostname) {
  if (net.isIP(hostname)) return [hostname];
  try {
    const records = await dns.lookup(hostname, { all: true, verbatim: true });
    return records.map((record) => record.address).filter(Boolean);
  } catch {
    return [];
  }
}

export async function enforceRemoteSourcePolicy(urlString, policy = {}) {
  const url = new URL(urlString);
  const protocol = url.protocol.replace(/:$/, "");

  if (protocol !== "http" && protocol !== "https") {
    throw Object.assign(new Error(`Remote config scheme is not allowed: ${protocol}`), { code: "DOTENV_REMOTE_SCHEME_DENIED" });
  }

  const requireHttps = policy.requireHttps !== undefined ? policy.requireHttps === true : !isLoopbackHost(url.hostname);
  if (requireHttps && protocol !== "https") {
    throw Object.assign(new Error(`Remote config requires https: ${url.origin}`), { code: "DOTENV_REMOTE_HTTPS_REQUIRED" });
  }

  const href = url.toString();
  if (policy.deny && matchesAny(href, policy.deny)) {
    throw Object.assign(new Error(`Remote config URL denied by policy: ${url.origin}`), { code: "DOTENV_REMOTE_DENIED" });
  }

  if (policy.allow && asArray(policy.allow).length > 0 && !matchesAny(href, policy.allow)) {
    throw Object.assign(new Error(`Remote config URL is not in allowlist: ${url.origin}`), { code: "DOTENV_REMOTE_NOT_ALLOWED" });
  }

  if (policy.blockPrivateIp !== false && !isLoopbackHost(url.hostname)) {
    const addresses = await resolveHost(url.hostname);
    if (addresses.some(isPrivateIp)) {
      throw Object.assign(new Error(`Remote config host resolves to a private address: ${url.hostname}`), { code: "DOTENV_REMOTE_PRIVATE_IP" });
    }
  }

  return url;
}

export function enforceRemoteResponseLimit(currentBytes, chunkBytes, maxResponseBytes) {
  const max = Number(maxResponseBytes || 0);
  if (max <= 0) return currentBytes + chunkBytes;
  const next = currentBytes + chunkBytes;
  if (next > max) {
    throw Object.assign(new Error(`Remote config response exceeded maxResponseBytes (${next} > ${max})`), { code: "DOTENV_REMOTE_RESPONSE_TOO_LARGE" });
  }
  return next;
}

export default { enforceRemoteSourcePolicy, enforceRemoteResponseLimit };
