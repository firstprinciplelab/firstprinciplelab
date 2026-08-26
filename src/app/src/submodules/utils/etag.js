import { createHash } from "crypto";

"use strict";// moved import for { createHash }

// ETag from (size + mtimeMs) or from a Buffer/String payload.
// Strong: "<hex>"  Weak: W/"<hex>"
function _hexFrom(input) {
  const h = createHash("sha1");
  if (Buffer.isBuffer(input)) h.update(input);
  else h.update(String(input));
  return h.digest("hex");
}

function strong(sizeOrBuf, mtimeMs) {
  if (Buffer.isBuffer(sizeOrBuf) || typeof sizeOrBuf === "string") {
    return `"${_hexFrom(sizeOrBuf)}"`;
  }
  const v = `${Number(sizeOrBuf)}-${Math.floor(Number(mtimeMs||0))}`;
  return `"${_hexFrom(v)}"`;
}
function weak(sizeOrBuf, mtimeMs) {
  const s = strong(sizeOrBuf, mtimeMs);
  return s.startsWith("W/") ? s : `W/${s}`;
}

function parseList(header) {
  return String(header||"").split(",").map(x=>x.trim()).filter(Boolean);
}

function match(etag, listHeader) {
  if (!etag || !listHeader) return false;
  const list = parseList(listHeader);
  for (let i=0;i<list.length;i++) {
    const t = list[i];
    if (t === "*" || t === etag || t === weak(etag)) return true;
    // strong/weak comparison handling
    if (t.startsWith('W/"') && etag.startsWith('"') && t.slice(2) === etag) return true;
    if (etag.startsWith('W/"') && t.startsWith('"') && etag.slice(2) === t) return true;
  }
  return false;
}

export default { strong, weak, match };
export { strong, weak, match };
