"use strict";

// Minimal, strict-by-default CORS header builder.
// Returns { status?, headers } to be applied by the caller.
function build(req, {
  origin = null, // Set to string or function(reqOrigin) → allowed? to enable. Default deny.
  methods = ["GET","HEAD","POST"],
  headers = [],
  allowCredentials = false,
  maxAgeSec = 600,
  exposeHeaders = [],
} = {}) {
  const h = {};
  const reqOrigin = req.headers.origin;
  const reqMethod = req.method;
  const reqHeaders = req.headers["access-control-request-headers"];

  // Simple request
  if (reqMethod !== "OPTIONS") {
    if (!origin) return { headers: h }; // deny by default
    const ok = typeof origin === "function" ? origin(reqOrigin) : origin;
    if (!ok) return { headers: h };
    h["Access-Control-Allow-Origin"] = ok === true ? reqOrigin : ok;
    if (allowCredentials) h["Access-Control-Allow-Credentials"] = "true";
    if (exposeHeaders.length) h["Access-Control-Expose-Headers"] = exposeHeaders.join(", ");
    return { headers: h };
  }

  // Preflight
  if (!origin) return { status: 204, headers: h };
  const ok = typeof origin === "function" ? origin(reqOrigin) : origin;
  if (!ok) return { status: 204, headers: h };
  h["Access-Control-Allow-Origin"] = ok === true ? reqOrigin : ok;
  h["Access-Control-Allow-Methods"] = methods.join(", ");
  if (allowCredentials) h["Access-Control-Allow-Credentials"] = "true";
  if (headers.length || reqHeaders) h["Access-Control-Allow-Headers"] = headers.length ? headers.join(", ") : String(reqHeaders || "");
  if (maxAgeSec) h["Access-Control-Max-Age"] = String(maxAgeSec);
  return { status: 204, headers: h };
}

export default  build ;
export { build };

