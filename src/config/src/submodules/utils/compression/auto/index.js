'use strict';
import Z from "zlib";

// moved import for Z

const MODE_TEXT = Z.constants.BROTLI_MODE_TEXT;
const MODE_GENERIC = Z.constants.BROTLI_MODE_GENERIC;

function extOf(filename) {
  if (typeof filename !== 'string') return '';
  const idx = filename.lastIndexOf('.');
  return idx >= 0 ? filename.slice(idx + 1).toLowerCase() : '';
}

function chooseCodec(meta) {
  const m = meta || {};
  const size = typeof m.sizeBytes === 'number' ? m.sizeBytes : -1;
  const goal = typeof m.goal === 'string' ? m.goal : 'speed'; // 'speed'|'ratio'|'max'|'offline'
  const filename = typeof m.filename === 'string' ? m.filename : '';
  const ext = extOf(filename);
  const isJSON = m.isJSON === true || ext === 'json' || ext === 'jsonc';
  const isNDJSON = m.ndjson === true || ext === 'ndjson';
  const smallTextThreshold = 1536; // 1.5KB

  if (isNDJSON === true) {
    return {
      algo: 'gzip',
      level: 6,
      gzip: { flush: Z.constants.Z_SYNC_FLUSH, finishFlush: Z.constants.Z_SYNC_FLUSH }
    };
  }

  if (isJSON === true) {
    // JSON compresses very well with Brotli (text mode).
    let q = 6;
    if (goal === 'ratio') q = 8;
    if (goal === 'max') q = 10;
    if (goal === 'offline') q = 11;
    if (size >= 0 && size <= smallTextThreshold) {
      // small JSON: prefer speed unless explicitly max/offline
      if (goal === 'max' || goal === 'offline') {
        // still use br but moderate for small buffers
        q = Math.min(q, 9);
      } else {
        // Gzip level 6 is often faster for tiny payloads
        return { algo: 'gzip', level: 6 };
      }
    }
    return { algo: 'br', brotliParams: { mode: MODE_TEXT, quality: q } };
  }

  // Binary or unknown text: choose gzip for speed/balance
  let level = 6;
  if (goal === 'ratio') level = 7;
  if (goal === 'max') level = 9;
  if (goal === 'offline') level = 9;

  return { algo: 'gzip', level: level };
}

export default {
  chooseCodec
};


