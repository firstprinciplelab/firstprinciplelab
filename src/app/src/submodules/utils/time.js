import { performance } from "perf_hooks";



const UNITS = { ms:1, s:1000, m:60000, h:3600000, d:86400000 };

function parseDuration(input) {
  if (input == null) return null;
  if (typeof input === "number") return Math.max(0, Math.floor(input));
  const s = String(input).trim().toLowerCase();
  if (!s) return null;
  let i=0, n=s.length;
  while (i<n && (s[i]===" " || s[i]==="+")) i++;
  let j = i;
  while (j<n && (s[j] === "." || (s[j] >= "0" && s[j] <= "9"))) j++;
  const num = Number(s.slice(i,j));
  if (!Number.isFinite(num)) return null;
  const unit = s.slice(j).replace(/\s+/g, "") || "ms";
  const mult = UNITS[unit];
  if (!mult) return null;
  return Math.floor(num * mult);
}

function imfFixdate(dateLike = Date.now()) {
  const d = (dateLike instanceof Date) ? dateLike : new Date(dateLike);
  // toUTCString already uses IMF-fixdate in Node
  return d.toUTCString();
}

function nowHiRes() {
  // microseconds since arbitrary origin for monotonic durations
  return Math.floor(performance.timeOrigin * 1000 + performance.now() * 1000);
}

export default { parseDuration, imfFixdate, nowHiRes };
export { parseDuration, imfFixdate, nowHiRes };
