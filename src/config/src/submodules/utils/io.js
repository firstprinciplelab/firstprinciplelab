'use strict';
import fs from "fs";
import fsp from "fs/promises";
import path from "path";
import { err } from "./errors.js";
import { isWithinRoot } from "./path.js";
import { parseJSON } from "./json.js";

// moved import for fs// moved import for fsp// moved import for path// moved import for { err }// moved import for { isWithinRoot }

async function readFileUTF8(filePath, opts) {
  const options = opts && typeof opts === 'object' ? opts : {};
  const signal = options.signal || undefined;
  const maxBytes = Number.isFinite(options.maxBytes) ? options.maxBytes : 8 * 1024 * 1024; // 8MB default cap
  const root = typeof options.root === 'string' ? options.root : path.dirname(filePath);

  if (isWithinRoot(root, filePath) === false) {
    throw err('ERR_IO_SANDBOX', 'Path not within root', { root, filePath });
  }
  const st = await fsp.stat(filePath, { signal }).catch((e) => {
    throw err('ERR_IO_STAT', `Cannot stat file: ${filePath}`, { message: e.message });
  });
  if (st.size > maxBytes) {
    throw err('ERR_IO_MAX_BYTES', `File too large: ${st.size} bytes > ${maxBytes}`, { size: st.size, maxBytes });
  }
  const buf = await fsp.readFile(filePath, { encoding: 'utf8', signal });
  return buf;
}

// Streaming JSON/NDJSON reader with size cap
async function readJSONStream(filePath, opts) {
  const options = opts && typeof opts === 'object' ? opts : {};
  const signal = options.signal || undefined;
  const maxBytes = Number.isFinite(options.maxBytes) ? options.maxBytes : 8 * 1024 * 1024;
  const mode = options.mode || 'auto'; // 'auto' | 'json' | 'ndjson'
  const root = typeof options.root === 'string' ? options.root : path.dirname(filePath);

  if (isWithinRoot(root, filePath) === false) {
    throw err('ERR_IO_SANDBOX', 'Path not within root', { root, filePath });
  }

  let bytes = 0;
  let buffer = '';
  let ndjson = (mode === 'ndjson');
  let parsedLines = [];
  const stream = fs.createReadStream(filePath, { encoding: 'utf8', highWaterMark: 64 * 1024, signal });

  const onData = (chunk) => {
    bytes += Buffer.byteLength(chunk, 'utf8');
    if (bytes > maxBytes) {
      stream.destroy(err('ERR_IO_MAX_BYTES', `Stream too large: > ${maxBytes} bytes`, { maxBytes }));
      return;
    }
    buffer += chunk;
    if (ndjson === true) {
      let idx;
      while ((idx = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 1);
        const t = line.trim();
        if (t === '') continue;
        try {
          parsedLines.push(JSON.parse(t));
        } catch (e) {
          // Fallback to JSON mode
          ndjson = false;
          parsedLines = [];
          // keep full buffer including consumed lines for full JSON parse
          buffer = line + '\n' + buffer;
          break;
        }
      }
    }
  };

  const parseEnd = async () => {
    if (ndjson === true) {
      const last = buffer.trim();
      if (last !== '') {
        parsedLines.push(JSON.parse(last));
      }
      return parsedLines;
    }
    // Full JSON parse (with JSONC-aware error reporting)
   // moved import for { parseJSON }
    return parseJSON(buffer, { jsonc: false });
  };

  return new Promise((resolve, reject) => {
    stream.on('data', onData);
    stream.on('error', (e) => reject(err('ERR_IO_STREAM', 'Read stream failed', { message: e.message })));
    stream.on('end', () => {
      Promise.resolve()
        .then(parseEnd)
        .then(resolve)
        .catch((e) => reject(e));
    });
  });
}

async function atomicWriteFile(filePath, data, opts) {
  const options = opts && typeof opts === 'object' ? opts : {};
  const tmpSuffix = typeof options.tmpSuffix === 'string' ? options.tmpSuffix : '.tmp';
  const mode = Number.isInteger(options.mode) ? options.mode : 0o600;
  const root = typeof options.root === 'string' ? options.root : path.dirname(filePath);

  if (isWithinRoot(root, filePath) === false) {
    throw err('ERR_IO_SANDBOX', 'Path not within root', { root, filePath });
  }

  const dir = path.dirname(filePath);
  const base = path.basename(filePath);
  const tempPath = path.join(dir, base + tmpSuffix);

  const content = (typeof data === 'string' || Buffer.isBuffer(data) === true) ? data : String(data);
  let fh;
  try {
    fh = await fsp.open(tempPath, 'w', mode);
    if (typeof content === 'string') {
      await fh.writeFile(content, { encoding: 'utf8' });
    } else {
      await fh.writeFile(content);
    }
    await fh.sync();
  } catch (e) {
    if (fh && typeof fh.close === 'function') { try { await fh.close(); } catch (_) {} }
    throw err('ERR_IO_WRITE', 'Failed to write temp file', { tempPath, message: e.message });
  }
  try {
    await fsp.rename(tempPath, filePath);
    // fsync directory for durability on crash-safe filesystems
    const dh = await fsp.open(dir, 'r');
    try { await dh.sync(); } finally { await dh.close(); }
  } catch (e) {
    throw err('ERR_IO_RENAME', 'Failed to rename temp file atomically', { tempPath, filePath, message: e.message });
  } finally {
    if (fh && typeof fh.close === 'function') { try { await fh.close(); } catch (_) {} }
  }
  return true;
}

export default { readFileUTF8, readJSONStream, atomicWriteFile };
export  { readFileUTF8, readJSONStream, atomicWriteFile };


