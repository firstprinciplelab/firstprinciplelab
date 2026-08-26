"use strict";

function parseCacheControl(header) {
  const out = {};
  if (!header) return out;
  const parts = String(header).split(","); 
  for (let i=0;i<parts.length;i++) {
    const seg = parts[i].trim();
    if (!seg) continue;
    const eq = seg.indexOf("=");
    if (eq === -1) out[seg.toLowerCase()] = true;
    else out[seg.slice(0,eq).trim().toLowerCase()] = parseInt(seg.slice(eq+1).trim(),10);
  }
  return out;
}

function buildCacheControl(obj) {
  const parts = [];
  const keys = Object.keys(obj||{});
  for (let i=0;i<keys.length;i++) {
    const k = keys[i], v = obj[k];
    if (v === true) parts.push(k);
    else if (v !== false && v != null) parts.push(`${k}=${v}`);
  }
  return parts.join(", ");
}

function freshness({ responseDate=Date.now(), headers={} } = {}) {
  const cc = parseCacheControl(headers["cache-control"] || headers["Cache-Control"]);
  if (cc["no-store"]) return { cacheable:false, fresh:false, maxAge:0, age:0, ttl:0 };
  const ageHdr = Number(headers["age"] || headers["Age"] || 0) || 0;
  const dateHdr = Date.parse(headers["date"] || headers["Date"] || responseDate);
  const expHdr = headers["expires"] || headers["Expires"];
  const maxAge = Number.isFinite(cc["s-maxage"]) ? cc["s-maxage"]
               : Number.isFinite(cc["max-age"]) ? cc["max-age"]
               : (expHdr ? Math.max(0, Math.floor((Date.parse(expHdr) - dateHdr)/1000)) : 0);
  const age = Math.max(0, Math.floor((Date.now() - dateHdr)/1000) + ageHdr);
  const fresh = maxAge > age;
  const ttl = Math.max(0, maxAge - age);
  return { cacheable: maxAge>0 && !cc["no-cache"], fresh, maxAge, age, ttl };
}

export default { parseCacheControl, buildCacheControl, freshness };
export { parseCacheControl, buildCacheControl, freshness };
