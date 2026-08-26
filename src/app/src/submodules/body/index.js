'use strict';

import { pipeline } from "node:stream";
import { StringDecoder } from "node:string_decoder";
import { Buffer } from "node:buffer";
import { once } from "node:events";



function readStream(req, { limitBytes = 1 * 1024 * 1024 } = {}) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    function onData(chunk) {
      total += chunk.length;
      if (total > limitBytes) {
        cleanup();
        reject(new Error('PayloadTooLarge'));
        return;
      }
      chunks.push(chunk);
    }
    function onEnd() {
      cleanup();
      resolve(Buffer.concat(chunks, total));
    }
    function onErr(err) {
      cleanup();
      reject(err);
    }
    function cleanup() {
      req.off('data', onData);
      req.off('end', onEnd);
      req.off('error', onErr);
    }
    req.on('data', onData);
    req.on('end', onEnd);
    req.on('error', onErr);
  });
}

function parseCharset(contentType) {
  if (!contentType) return 'utf-8';
  const semi = contentType.indexOf(';');
  if (semi === -1) return 'utf-8';
  const params = contentType.slice(semi + 1).split(';');
  for (const p of params) {
    const [k, v] = p.split('=').map(s => s && s.trim().toLowerCase());
    if (k === 'charset' && v) return v;
  }
  return 'utf-8';
}

async function asText(req, { limit = '1mb', encoding } = {}) {
  const limitBytes = typeof limit === 'string' ? bytes(limit) : limit;
  const buf = await readStream(req, { limitBytes });
  const enc = encoding || parseCharset(req.headers['content-type']);
  return buf.toString(enc);
}

async function asJSON(req, opts = {}) {
  const t = await asText(req, opts);
  try {
    return JSON.parse(t);
  } catch (err) {
    const e = new Error('MalformedJSON');
    e.cause = err;
    throw e;
  }
}

async function asForm(req, opts = {}) {
  const t = await asText(req, opts);
  const out = Object.create(null);
  for (const kv of t.split('&')) {
    if (!kv) continue;
    const [k, v] = kv.split('=');
    const kk = decodeURIComponent(k || '').replace(/\+/g, ' ');
    const vv = decodeURIComponent(v || '').replace(/\+/g, ' ');
    if (out[kk] == null) out[kk] = vv;
    else if (Array.isArray(out[kk])) out[kk].push(vv);
    else out[kk] = [out[kk], vv];
  }
  return out;
}

function bytes(s) {
  // tiny parser: supports "b", "kb", "mb", "gb" (case-insensitive)
  const m = /^(\d+(?:\.\d+)?)\s*(b|kb|mb|gb)?$/i.exec(String(s).trim());
  if (!m) return Number(s) || 0;
  const n = Number(m[1]);
  const u = (m[2] || 'b').toLowerCase();
  if (u === 'b') return Math.floor(n);
  if (u === 'kb') return Math.floor(n * 1024);
  if (u === 'mb') return Math.floor(n * 1024 * 1024);
  if (u === 'gb') return Math.floor(n * 1024 * 1024 * 1024);
  return Math.floor(n);
}



export  {
  readStream,
  asText,
  asJSON,
  asForm,
  bytes,
};


export default {
  readStream,
  asText,
  asJSON,
  asForm,
  bytes,
};

