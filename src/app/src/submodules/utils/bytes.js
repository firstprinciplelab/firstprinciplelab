"use strict";

const DEC = { b:1, kb:1e3, mb:1e6, gb:1e9, tb:1e12 };
const BIN = { b:1, kib:1024, mib:1024**2, gib:1024**3, tib:1024**4 };

function parseByteSize(input, { binary=false } = {}) {
  if (input == null) return null;
  if (typeof input === "number" && Number.isFinite(input)) return Math.max(0, Math.floor(input));
  const s = String(input).trim().toLowerCase();
  if (!s) return null;
  let i = 0, n = s.length;
  while (i < n && (s[i] === " " || s[i] === "+")) i++;
  let num = 0, dot = -1;
  for (let j = i; j < n; j++) {
    const c = s.charCodeAt(j);
    if (c >= 48 && c <= 57) { /* digit */ }
    else if (c === 46 && dot === -1) dot = j;
    else { n = j; break; }
  }
  num = Number(s.slice(i, n));
  if (!Number.isFinite(num)) return null;
  const unit = s.slice(n).replace(/\s+/g, "");
  if (unit === "" || unit === "b") return Math.floor(num);
  const map = binary ? BIN : DEC;
  const u = map[unit] ?? map[unit + "b"] ?? null;
  if (!u) {
    // try both systems
    const u2 = DEC[unit] ?? DEC[unit+"b"] ?? BIN[unit] ?? BIN[unit+"b"];
    if (!u2) return null;
    return Math.floor(num * u2);
  }
  return Math.floor(num * u);
}

function formatByteSize(bytes, { binary=false, fraction=1 } = {}) {
  let b = Math.max(0, Number(bytes) || 0);
  const units = binary
    ? [["TiB", BIN.tib], ["GiB", BIN.gib], ["MiB", BIN.mib], ["KiB", BIN.kib], ["B",1]]
    : [["TB", DEC.tb], ["GB", DEC.gb], ["MB", DEC.mb], ["KB", DEC.kb], ["B",1]];
  for (let i=0;i<units.length;i++) {
    const [name, v] = units[i];
    if (b >= v || i === units.length-1) {
      if (v === 1) return `${b|0} ${name}`;
      return `${(b / v).toFixed(fraction)} ${name}`;
    }
  }
}

export default { parseByteSize, formatByteSize };
export  { parseByteSize, formatByteSize };
