import path from "path";
import { URL } from "url";

"use strict";// moved import for path// moved import for { URL }

function decodeComponentSafe(s) {
  try { return decodeURIComponent(s); } catch { return s; }
}
function safeURL(input, base = "http://localhost") {
  try { return new URL(input, base); } catch { return null; }
}
// Join ensuring no traversal outside root; returns null if attempted.
function safePathJoin(root, ...segs) {
  const joined = path.posix.join("/", ...segs.map(x => decodeComponentSafe(String(x))).join("/")).normalize("NFC");
  const full = path.posix.normalize(path.posix.join(root, joined));
  const normRoot = path.posix.normalize(root).replace(/\/+$/,"");
  if (!full.startsWith(normRoot + "/") && full !== normRoot) return null;
  return full;
}

export default { decodeComponentSafe, safeURL, safePathJoin };
export  { decodeComponentSafe, safeURL, safePathJoin };
