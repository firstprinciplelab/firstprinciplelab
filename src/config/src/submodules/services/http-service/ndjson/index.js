'use strict';
import { StringDecoder } from "string_decoder";

// moved import for { StringDecoder }

function parseNDJSONStream(readable, onItem, opts) {
  const o = opts || {};
  const maxLineBytes = typeof o.maxLineBytes === 'number' && o.maxLineBytes > 0 ? o.maxLineBytes : (1024 * 1024);
  const decoder = new StringDecoder('utf8');
  let buf = '';
  let bytesInLine = 0;

  return new Promise(function (resolve, reject) {
    let done = false;

    function safeDone(err) {
      if (done === true) return;
      done = true;
      if (err) reject(err); else resolve();
    }

    readable.on('data', function (chunk) {
      if (done === true) return;
      const str = decoder.write(chunk);
      buf += str;
      bytesInLine += chunk.length;
      if (bytesInLine > maxLineBytes) {
        safeDone(new Error('NDJSON line exceeded maxLineBytes: ' + String(maxLineBytes)));
        return;
      }
      let idx = buf.indexOf('\n');
      while (idx !== -1) {
        const line = buf.slice(0, idx);
        buf = buf.slice(idx + 1);
        bytesInLine = 0;
        const trimmed = line.trim();
        if (trimmed.length > 0) {
          try {
            const item = JSON.parse(trimmed);
            if (typeof onItem === 'function') onItem(item);
          } catch (e) {
            safeDone(e);
            return;
          }
        }
        idx = buf.indexOf('\n');
      }
    });

    readable.on('end', function () {
      const last = decoder.end();
      if (last && last.length > 0) {
        buf += last;
      }
      const finalLine = buf.trim();
      if (finalLine.length > 0) {
        try {
          const item = JSON.parse(finalLine);
          if (typeof onItem === 'function') onItem(item);
        } catch (e) {
          safeDone(e);
          return;
        }
      }
      safeDone();
    });

    readable.on('error', function (err) { safeDone(err); });
    readable.on('close', function () {
      if (done === false) safeDone();
    });
  });
}

export default { parseNDJSONStream };
export  { parseNDJSONStream };


