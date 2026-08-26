'use strict';
import { createRequire as __createRequire } from 'node:module';
const require = __createRequire(import.meta.url);

import http from "http";
import https from "https";
import { createVerify, createHmac, timingSafeEqual, createPublicKey } from "crypto";
import { pipeline } from "stream";
import { StringDecoder } from "string_decoder";
import { URL } from "url";

// moved import for http// moved import for https// moved import for { createVerify, createHmac, timingSafeEqual, createPublicKey }// moved import for { pipeline }// moved import for { StringDecoder }// moved import for { URL }

function constantTimeEqual(a, b) {
  try {
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  } catch (_) { return false; }
}

function verifyHMAC(key, payload, signature) {
  const h = createHmac('sha256', key);
  h.update(payload);
  const digest = h.digest();
  return constantTimeEqual(digest, signature);
}

function verifyEd25519(pubKey, payload, signature) {
  try {
    const keyObj = Buffer.isBuffer(pubKey) ? createPublicKey({ key: pubKey, format: 'der', type: 'spki' }) : pubKey;
    return createVerify(null).verify(keyObj, payload, signature);
  } catch (e) {
    // Node 18 supports ed25519 via crypto.verify with null algorithm using KeyObject
    try {
      return require('crypto').verify(null, payload, pubKey, signature);
    } catch (e2) {
      return false;
    }
  }
}

function createWebhookServer(opts) {
  const o = opts || {};
  const path = typeof o.path === 'string' ? o.path : '/webhook';
  const verify = o.verify || {};
  const onEvent = typeof o.onEvent === 'function' ? o.onEvent : function () {};
  const maxBytes = typeof o.maxBytes === 'number' && o.maxBytes > 0 ? o.maxBytes : (2 * 1024 * 1024);
  const allowContentType = (o.contentType || 'application/json').toLowerCase();
  const timeSkewMs = typeof o.timeSkewMs === 'number' ? o.timeSkewMs : 300000;

  const serverMod = o.tls ? https : http;

  const server = serverMod.createServer(o.tls || {}, function (req, res) {
    if (req.method !== 'POST') {
      res.statusCode = 405; res.end('Method Not Allowed'); return;
    }
    const url = new URL(req.url, 'http://' + (req.headers.host || 'localhost'));
    if (url.pathname !== path) {
      res.statusCode = 404; res.end('Not Found'); return;
    }
    const ct = (req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    if (ct !== allowContentType) {
      res.statusCode = 415; res.end('Unsupported Media Type'); return;
    }

    let size = 0;
    const chunks = [];
    req.on('data', function (chunk) {
      size += chunk.length;
      if (size > maxBytes) {
        try { req.destroy(); } catch (_) {}
      } else {
        chunks.push(chunk);
      }
    });
    req.on('end', function () {
      const body = Buffer.concat(chunks);
      const now = Date.now();

      if (verify && typeof verify.type === 'string') {
        const tHeader = req.headers['x-timestamp'];
        if (typeof tHeader === 'string') {
          const t = parseInt(tHeader, 10);
          if (Number.isFinite(t) === true) {
            const skew = Math.abs(now - t);
            if (skew > timeSkewMs) {
              res.statusCode = 401; res.end('Invalid timestamp'); return;
            }
          }
        }
        if (verify.type === 'hmac') {
          const sigHex = req.headers['x-signature'] || '';
          const sig = typeof sigHex === 'string' ? Buffer.from(sigHex.replace(/^0x/, ''), 'hex') : Buffer.alloc(0);
          const ok = verifyHMAC(verify.key || Buffer.alloc(0), body, sig);
          if (ok === false) { res.statusCode = 401; res.end('Invalid signature'); return; }
        } else if (verify.type === 'ed25519') {
          const sigHex = req.headers['x-signature'] || '';
          const sig = typeof sigHex === 'string' ? Buffer.from(sigHex.replace(/^0x/, ''), 'hex') : Buffer.alloc(0);
          const ok = verifyEd25519(verify.pubKey, body, sig);
          if (ok === false) { res.statusCode = 401; res.end('Invalid signature'); return; }
        }
      }

      let json = null;
      try {
        const dec = new StringDecoder('utf8');
        const str = dec.end(body);
        json = str.length > 0 ? JSON.parse(str) : null;
      } catch (e) {
        // ignore json parse errors; pass raw
      }

      const evt = { headers: req.headers, body: body, json: json, path: path, method: 'POST' };
      try { onEvent(evt); } catch (_) {}

      res.statusCode = 200;
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ ok: true }));
    });
    req.on('error', function () {
      res.statusCode = 400; res.end('Bad Request');
    });
  });

  server.listen(o.port || 0, o.host || '127.0.0.1');

  return {
    server: server,
    close: function close(cb) {
      try { server.close(cb); } catch (e) { if (typeof cb === 'function') cb(e); }
    }
  };
}

export default { createWebhookServer };
export  { createWebhookServer };


