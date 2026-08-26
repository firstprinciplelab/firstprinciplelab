import { createHmac, timingSafeEqual } from "crypto";

"use strict";// moved import for { createHmac, timingSafeEqual }

function parse(cookieHeader) {
  const out = Object.create(null);
  if (!cookieHeader) return out;
  const s = String(cookieHeader);
  let i=0, n=s.length;
  while (i<n) {
    // name
    let j = s.indexOf("=", i); if (j === -1) break;
    const name = s.slice(i, j).trim();
    i = j+1;
    // value
    let end = s.indexOf(";", i); if (end === -1) end = n;
    const val = decodeURIComponent(s.slice(i, end).trim());
    out[name] = val;
    i = end + 1; if (i < n && s[i] === " ") i++;
  }
  return out;
}

function serialize(name, value, opts={}) {
  let v = encodeURIComponent(String(value));
  let str = `${name}=${v}`;
  if (opts.maxAge != null) str += `; Max-Age=${Math.floor(opts.maxAge)}`;
  if (opts.domain) str += `; Domain=${opts.domain}`;
  if (opts.path) str += `; Path=${opts.path}`;
  if (opts.expires) str += `; Expires=${(opts.expires instanceof Date?opts.expires:new Date(opts.expires)).toUTCString()}`;
  if (opts.httpOnly !== false) str += `; HttpOnly`;
  if (opts.secure !== false) str += `; Secure`;
  if (opts.sameSite != null) {
    const v = String(opts.sameSite).toLowerCase();
    const ss = v === "none" ? "None" : v === "lax" ? "Lax" : "Strict";
    str += `; SameSite=${ss}`;
  }
  return str;
}

// Signing: HMAC-SHA256 over "name=value", Base64URL
function b64url(b){ return Buffer.from(b).toString("base64").replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,""); }
function sign(name, value, secret) {
  const data = `${name}=${value}`;
  const mac = createHmac("sha256", secret).update(data).digest();
  return `${value}.${b64url(mac)}`;
}
function verify(name, signedValue, secret) {
  const i = signedValue.lastIndexOf(".");
  if (i === -1) return { valid:false, value:null };
  const raw = signedValue.slice(0,i);
  const sig = signedValue.slice(i+1);
  const mac = createHmac("sha256", secret).update(`${name}=${raw}`).digest();
  const ok = timingSafeEqual(Buffer.from(sig.replace(/-/g,"+").replace(/_/g,"/"),"base64"), mac);
  return { valid: ok, value: ok ? raw : null };
}

export default { parse, serialize, sign, verify };
export { parse, serialize, sign, verify };
