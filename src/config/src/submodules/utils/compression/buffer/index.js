'use strict';
import Z from "zlib";
import { promisify } from "util";
import { chooseCodec } from "./compression.auto/index.js";
import { OversizeError, CodecError, TimeoutError } from "./errors/index.js";
import { getDictionary } from "./compression.dict/index.js";

// moved import for Z// moved import for { promisify }// moved import for { chooseCodec }// moved import for { OversizeError, CodecError, TimeoutError }// moved import for { getDictionary }

const gzipAsync = promisify(Z.gzip);
const deflateAsync = promisify(Z.deflate);
const deflateRawAsync = promisify(Z.deflateRaw);
const brotliCompressAsync = promisify(Z.brotliCompress);

const gunzipAsync = promisify(Z.gunzip);
const inflateAsync = promisify(Z.inflate);
const inflateRawAsync = promisify(Z.inflateRaw);
const brotliDecompressAsync = promisify(Z.brotliDecompress);

function composeAbortRace(signal, deadlineMs) {
  return new Promise(function (resolve, reject) {
    if (signal && signal.aborted === true) {
      reject(signal.reason || new Error('Aborted'));
      return;
    }
    let timer = null;
    function onAbort() {
      cleanup();
      reject(signal.reason || new Error('Aborted'));
    }
    function onTimeout() {
      cleanup();
      reject(new TimeoutError(deadlineMs));
    }
    function cleanup() {
      if (signal && typeof signal.removeEventListener === 'function') {
        signal.removeEventListener('abort', onAbort);
      }
      if (timer !== null) clearTimeout(timer);
    }
    if (signal && typeof signal.addEventListener === 'function') {
      signal.addEventListener('abort', onAbort);
    }
    if (typeof deadlineMs === 'number' && isNaN(deadlineMs) === false) {
      timer = setTimeout(onTimeout, deadlineMs);
      if (typeof timer.unref === 'function') timer.unref();
    }
    // Never resolve; only rejects to race with zlib promise
  });
}

function getDeflateDictBuffer(dictOpt) {
  if (!dictOpt) return undefined;
  if (Buffer.isBuffer(dictOpt) === true) return dictOpt;
  if (typeof dictOpt === 'object' && typeof dictOpt.name === 'string' && typeof dictOpt.version === 'number') {
    return getDictionary(dictOpt.name, dictOpt.version);
  }
  return undefined;
}

async function compressBuffer(buf, opts) {
  if (Buffer.isBuffer(buf) !== true) throw new TypeError('compressBuffer expects Buffer');
  const o = opts || {};
  const maxIn = typeof o.maxInputBytes === 'number' ? o.maxInputBytes : Infinity;
  if (buf.length > maxIn) {
    throw new OversizeError('Input exceeds maxInputBytes', { limit: maxIn, size: buf.length, direction: 'input' });
  }

  let algo = typeof o.algo === 'string' ? o.algo : 'auto';
  if (algo === 'auto') {
    const meta = { filename: o.filename, sizeBytes: buf.length, goal: o.goal, isJSON: o.isJSON, ndjson: o.ndjson };
    const picked = chooseCodec(meta);
    algo = picked.algo;
    if (algo === 'gzip' && typeof picked.level === 'number') o.level = picked.level;
    if (algo === 'br' && picked.brotliParams) o.brotli = picked.brotliParams;
  }

  const zlibOpts = {};
  if (typeof o.level === 'number') zlibOpts.level = o.level;
  if (o.gzip && typeof o.gzip === 'object') Object.assign(zlibOpts, o.gzip);
  if (o.brotli && typeof o.brotli === 'object') zlibOpts.params = normalizeBrotliParams(o.brotli);
  const dictBuf = getDeflateDictBuffer(o.dict);
  if (dictBuf) zlibOpts.dictionary = dictBuf;
  if (o.deterministic === false) {
    // leave user-specified mtime etc
  } else {
    if (algo === 'gzip') zlibOpts.mtime = 0; // stable
  }

  const worker = (async function run() {
    if (algo === 'gzip') return await gzipAsync(buf, zlibOpts);
    if (algo === 'deflate') return await deflateAsync(buf, zlibOpts);
    if (algo === 'deflateraw' || algo === 'deflateRaw') return await deflateRawAsync(buf, zlibOpts);
    if (algo === 'br' || algo === 'brotli') return await brotliCompressAsync(buf, zlibOpts);
    throw new CodecError('Unsupported codec for buffer compress: ' + String(algo), { algo: algo });
  })();

  // Race with abort/deadline
  const raced = (o.signal || typeof o.deadlineMs === 'number') ? Promise.race([worker, composeAbortRace(o.signal, o.deadlineMs)]) : worker;
  const out = await raced;

  const maxOut = typeof o.maxOutputBytes === 'number' ? o.maxOutputBytes : Infinity;
  if (out.length > maxOut) {
    throw new OversizeError('Output exceeds maxOutputBytes', { limit: maxOut, size: out.length, direction: 'output' });
  }
  return out;
}

async function decompressBuffer(buf, opts) {
  if (Buffer.isBuffer(buf) !== true) throw new TypeError('decompressBuffer expects Buffer');
  const o = opts || {};
  const algo = typeof o.algo === 'string' ? o.algo : 'auto'; // for 'auto' caller should set explicitly when possible
  const zlibOpts = {};
  const dictBuf = getDeflateDictBuffer(o.dict);
  if (dictBuf) zlibOpts.dictionary = dictBuf;

  const worker = (async function run() {
    if (algo === 'gzip') return await gunzipAsync(buf, zlibOpts);
    if (algo === 'deflate') return await inflateAsync(buf, zlibOpts);
    if (algo === 'deflateraw' || algo === 'deflateRaw') return await inflateRawAsync(buf, zlibOpts);
    if (algo === 'br' || algo === 'brotli') return await brotliDecompressAsync(buf, zlibOpts);
    if (algo === 'auto') {
      // best-effort: try gzip first (magic), else brotli
      if (buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b) return await gunzipAsync(buf, zlibOpts);
      // do not "guess" brotli; require explicit algo for safety in callers
      throw new CodecError('Cannot auto-detect buffer codec safely; please specify algo', { algo: 'auto' });
    }
    throw new CodecError('Unsupported codec for buffer decompress: ' + String(algo), { algo: algo });
  })();

  const raced = (o.signal || typeof o.deadlineMs === 'number') ? Promise.race([worker, composeAbortRace(o.signal, o.deadlineMs)]) : worker;
  return await raced;
}

function normalizeBrotliParams(br) {
  const params = {};
  if (br.mode !== undefined) params[Z.constants.BROTLI_PARAM_MODE] = br.mode;
  if (br.quality !== undefined) params[Z.constants.BROTLI_PARAM_QUALITY] = br.quality;
  if (br.lgwin !== undefined) params[Z.constants.BROTLI_PARAM_LGWIN] = br.lgwin;
  if (br.lgblock !== undefined) params[Z.constants.BROTLI_PARAM_LGBLOCK] = br.lgblock;
  return params;
}

export default {
  compressBuffer,
  decompressBuffer
};


