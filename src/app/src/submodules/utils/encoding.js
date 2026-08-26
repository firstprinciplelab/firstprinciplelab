import zlib from "zlib";

"use strict";// moved import for zlib

// Accept-Encoding negotiation: prefer br > gzip > identity
function choose(acceptEncoding) {
  const s = String(acceptEncoding || "").toLowerCase();
  if (!s || s.includes("*")) return "br"; // assume modern
  const parts = s.split(",").map(x=>x.trim());
  const q = (name) => {
    const p = parts.find(x => x.startsWith(name));
    if (!p) return 0;
    const m = /q=([0-9.]+)/.exec(p);
    return m ? parseFloat(m[1]) : 1;
  };
  const br = q("br"), gz = q("gzip"), id = q("identity");
  if (br > 0) return "br";
  if (gz > 0) return "gzip";
  if (id > 0) return null;
  return null;
}

function brotliStream() {
  return zlib.createBrotliCompress({
    params: {
      [zlib.constants.BROTLI_PARAM_MODE]: zlib.constants.BROTLI_MODE_TEXT,
      [zlib.constants.BROTLI_PARAM_QUALITY]: 5,
    },
  });
}
function gzipStream() { return zlib.createGzip({ level: 6 }); }

export default { choose, brotliStream, gzipStream };
export { choose, brotliStream, gzipStream };
