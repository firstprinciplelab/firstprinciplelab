"use strict";

// Build Content-Security-Policy header from object map.
// Example: build({ defaultSrc:["'self'"], imgSrc:["'self'","data:"] })
function esc(v){ return String(v).replace(/[\n\r]/g," "); }
function build(policy, { reportOnly=false } = {}) {
  const parts = [];
  const keys = Object.keys(policy||{});
  keys.sort();
  for (let i=0;i<keys.length;i++) {
    const k = keys[i];
    const vals = policy[k];
    if (vals == null) continue;
    const arr = Array.isArray(vals) ? vals : [vals];
    parts.push(`${k} ${arr.map(esc).join(" ")}`);
  }
  const header = reportOnly ? "Content-Security-Policy-Report-Only" : "Content-Security-Policy";
  return { header, value: parts.join("; ") };
}
export default build ;
export { build} ;
