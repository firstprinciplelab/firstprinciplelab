"use strict";
// Conditional request helpers

function isFresh(reqHeaders, { etag=null, lastModified=null } = {}) {
  const h = reqHeaders || {};
  const inm = h["if-none-match"] || h["If-None-Match"];
  if (inm && etag) {
    // any match yields fresh
    const list = String(inm).split(",").map(s=>s.trim());
    for (let i=0;i<list.length;i++) if (list[i] === "*" || list[i] === etag || ("W/"+etag) === list[i] || (etag.startsWith("W/") && list[i] === etag.slice(2))) return true;
  }
  const ims = h["if-modified-since"] || h["If-Modified-Since"];
  if (ims && lastModified != null) {
    const since = Date.parse(ims);
    const lm = (lastModified instanceof Date) ? lastModified.getTime() : Number(lastModified);
    if (Number.isFinite(since) && Number.isFinite(lm) && lm <= since) return true;
  }
  return false;
}

function ifMatch(reqHeaders, currentETag) {
  const h = reqHeaders || {};
  const im = h["if-match"] || h["If-Match"];
  if (!im) return true; // no constraint
  if (String(im).trim() === "*") return !!currentETag;
  const list = String(im).split(",").map(x=>x.trim());
  return currentETag ? list.includes(currentETag) || list.includes("W/"+currentETag) : false;
}

export default { isFresh, ifMatch };
export { isFresh, ifMatch };
