import negotiate from "./negotiate.js";

"use strict";// moved import for negotiate

function shouldNosniff(typeLike) {
  const t = negotiate.contentType(typeLike) || typeLike;
  // Rely on MIME’s nosniff-sensitive set via headers.for in negotiate
  const h = negotiate.headersFor(t);
  return !!h["X-Content-Type-Options"];
}

function isHostAllowed(host, { allow = null, deny = null } = {}) {
  if (deny && deny.has(host)) return false;
  if (allow && !allow.has(host)) return false;
  return true;
}

function isProtoSafe(proto) {
  const p = String(proto || "").toLowerCase();
  return p === "http" || p === "https";
}

export default { shouldNosniff, isHostAllowed, isProtoSafe };
export { shouldNosniff, isHostAllowed, isProtoSafe };
