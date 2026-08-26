"use strict";

// parse "bytes=0-499,500-999" → { unit:"bytes", ranges:[{start,end}], unsatisfiable:false }
function parse(header, size) {
  if (!header || size == null || size < 0) return null;
  const s = String(header).trim();
  const eq = s.indexOf("=");
  if (eq === -1) return null;
  const unit = s.slice(0, eq).trim().toLowerCase();
  if (!unit) return null;
  const spec = s.slice(eq+1).split(",").map(x=>x.trim()).filter(Boolean);
  const out = [];
  for (let i=0;i<spec.length;i++) {
    const seg = spec[i];
    const dash = seg.indexOf("-");
    if (dash === -1) continue;
    let startS = seg.slice(0, dash).trim();
    let endS = seg.slice(dash+1).trim();
    let start = startS === "" ? null : Number(startS);
    let end = endS === "" ? null : Number(endS);
    if (start == null && end == null) continue;
    if (start != null && !Number.isFinite(start)) continue;
    if (end != null && !Number.isFinite(end)) continue;

    if (start == null) { // suffix
      const len = Math.min(size, Math.max(0, end|0));
      start = size - len;
      end = size ? size - 1 : 0;
    } else {
      if (end == null || end >= size) end = size ? size - 1 : 0;
    }
    if (start > end || start >= size) continue;
    out.push({ start, end });
  }
  if (!out.length) return { unit, ranges: [], unsatisfiable: true, size };
  // coalesce
  out.sort((a,b)=> a.start - b.start);
  const merged = [ out[0] ];
  for (let i=1;i<out.length;i++) {
    const prev = merged[merged.length-1], cur = out[i];
    if (cur.start <= prev.end + 1) prev.end = Math.max(prev.end, cur.end);
    else merged.push({ start: cur.start, end: cur.end });
  }
  return { unit, ranges: merged, unsatisfiable: false, size };
}

function contentRange(unit, range, size) {
  if (!range) return `${unit} */${size}`;
  return `${unit} ${range.start}-${range.end}/${size}`;
}

export default { parse, contentRange };
export { parse, contentRange };
