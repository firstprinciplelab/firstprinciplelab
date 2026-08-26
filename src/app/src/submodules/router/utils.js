"use strict";

// src/submodules/router/utils.js

// Method <-> bit mapping (stable; matches docs)
const METHOD_BITS = Object.freeze({
  GET: 1 << 0,
  HEAD: 1 << 1,
  POST: 1 << 2,
  PUT: 1 << 3,
  DELETE: 1 << 4,
  PATCH: 1 << 5,
  OPTIONS: 1 << 6,
  CONNECT: 1 << 7,
  TRACE: 1 << 8, // off by default; opt-in only
});

// Sorted order for Allow header (HEAD follows GET when GET present)
const ALLOW_ORDER = ["GET", "HEAD", "POST", "PUT", "DELETE", "PATCH", "OPTIONS", "CONNECT", "TRACE"];

function methodToBit(method) {
  const m = String(method || "").toUpperCase();
  return METHOD_BITS[m] || 0;
}

function allowHeaderFromBits(bits) {
  // If GET exists but HEAD not, include HEAD (RFC 7231, auto-HEAD semantics)
  const hasGet = !!(bits & METHOD_BITS.GET);
  const hasHead = !!(bits & METHOD_BITS.HEAD);
  let b = bits;
  if (hasGet && !hasHead) b |= METHOD_BITS.HEAD;

  const out = [];
  for (let i = 0; i < ALLOW_ORDER.length; i++) {
    const name = ALLOW_ORDER[i];
    const bit = METHOD_BITS[name];
    // Default reject TRACE unless explicitly present
    if (name === "TRACE" && !(b & bit)) continue;
    if (b & bit) out.push(name);
  }
  return out.join(", ");
}

// Strip absolute-URI to origin-form path (e.g., "http://h/p?q" -> "/p")
function originForm(input) {
  const s = String(input || "");
  const i = s.indexOf("://");
  if (i === -1) return s;
  try {
    const u = new URL(s);
    return u.pathname + (u.search || "");
  } catch {
    return s; // best-effort; fallthrough to next steps
  }
}

// Normalize path: NFC, optional case, optional strict trailing slash handling
function normalizePath(path, { caseSensitive = false, strictRouting = false } = {}) {
  let s = originForm(path);
  if (!s || s[0] !== "/") s = "/" + (s || "");
  // Remove fragments; keep query for upstream but not for router matching
  const q = s.indexOf("?");
  if (q !== -1) s = s.slice(0, q);

  s = s.normalize("NFC");
  if (!strictRouting && s.length > 1 && s.endsWith("/")) s = s.slice(0, -1);
  if (!caseSensitive) s = s.toLowerCase();
  return s;
}

// Tolerant percent-decoder for a single segment.
// "safe": replace invalid sequences with U+FFFD and continue.
// "throw": throws DecodeError on invalid.
function decodeSegment(raw, mode) {
  if (raw.indexOf("%") === -1) return raw.normalize("NFC");
  let out = "";
  for (let i = 0; i < raw.length; i++) {
    const c = raw.charCodeAt(i);
    if (c === 37 /* % */) {
      if (i + 2 >= raw.length) {
        if (mode === "throw") throw new Error("Invalid percent-encoding");
        out += "\uFFFD";
        continue;
      }
      const h1 = raw[i + 1];
      const h2 = raw[i + 2];
      const cc = parseInt(h1 + h2, 16);
      if (Number.isNaN(cc)) {
        if (mode === "throw") throw new Error("Invalid percent-encoding");
        out += "\uFFFD";
        i += 2;
        continue;
      }
      out += String.fromCharCode(cc);
      i += 2;
    } else {
      out += raw[i];
    }
  }
  return out.normalize("NFC");
}

// Segment scanner that respects allowEncodedSlash
function scanSegments(pathname, { allowEncodedSlash = false } = {}) {
  const s = pathname;
  const out = [];
  let seg = "";
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    if (ch === 47 /* "/" */) {
      out.push(seg);
      seg = "";
      continue;
    }
    if (ch === 37 /* "%" */ && allowEncodedSlash && i + 2 < s.length) {
      const cc = parseInt(s[i + 1] + s[i + 2], 16);
      if (!Number.isNaN(cc) && cc === 47) {
        // Treat %2F as delimiter
        out.push(seg);
        seg = "";
        i += 2;
        continue;
      }
    }
    seg += s[i];
  }
  out.push(seg);
  // remove first empty item if leading slash created it
  if (out.length && out[0] === "") out.shift();
  return out;
}

// Parse a route pattern into tokens: STATIC / PARAM / REGEX / WILDCARD
function parseRoutePattern(pattern) {
  if (!pattern || pattern[0] !== "/") throw new Error("Route pattern must start with '/'");
  const segs = scanSegments(pattern, { allowEncodedSlash: false });
  const tokens = [];
  for (let i = 0; i < segs.length; i++) {
    const seg = segs[i];
    if (seg === "*") {
      tokens.push({ kind: "WILDCARD" });
      continue;
    }
    if (seg[0] === ":") {
      const open = seg.indexOf("(");
      if (open !== -1 && seg.endsWith(")")) {
        const name = seg.slice(1, open);
        const expr = seg.slice(open + 1, -1);
        const rx = new RegExp("^" + expr + "$");
        tokens.push({ kind: "REGEX", name, re: rx });
      } else {
        const name = seg.slice(1);
        tokens.push({ kind: "PARAM", name });
      }
      continue;
    }
    tokens.push({ kind: "STATIC", value: seg });
  }
  return tokens;
}

export default {
  METHOD_BITS,
  methodToBit,
  allowHeaderFromBits,
  normalizePath,
  decodeSegment,
  scanSegments,
  parseRoutePattern,
  ALLOW_ORDER,
};



export  {
  METHOD_BITS,
  methodToBit,
  allowHeaderFromBits,
  normalizePath,
  decodeSegment,
  scanSegments,
  parseRoutePattern,
  ALLOW_ORDER,
};
