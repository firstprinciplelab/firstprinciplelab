'use strict';
import { createRequire as __createRequire } from 'node:module';
const require = __createRequire(import.meta.url);

import EventEmitter from "events";
import fs from "fs";
import Client from "./client/index.js";
import { URL } from "url";
import { pipeline } from "stream";
import { createHash } from "crypto";
import { parseNDJSONStream } from "./ndjson/index.js";
import { fetchSSE } from "./sse/index.js";
import { InMemoryCache } from "./cache/index.js";
import { createWebhookServer } from "./webhook/index.js";
import { Readable } from "stream";



// src/submodules/services/http-service/index.js
// moved import for EventEmitter// moved import for { URL }// moved import for fs// moved import for { pipeline }// moved import for { createHash }
// moved import for Client// moved import for { parseNDJSONStream }// moved import for { fetchSSE }// moved import for { InMemoryCache }// moved import for { createWebhookServer }

class HttpService extends EventEmitter {
  constructor(opts) {
    super();
    const o = opts || {};
    this._opts = o;
    this._client = new Client(o);
    this._hooks = this._client.hooks;
    this._closed = false;
  }

  request(opts) {
    return this._client.request(opts);
  }

  get(url, opts) {
    const o = Object.assign({}, opts || {}, { method: 'GET', url: url });
    return this._client.request(o);
  }

  post(url, body, opts) {
    const o = Object.assign({}, opts || {}, { method: 'POST', url: url, body: body });
    return this._client.request(o);
  }

  put(url, body, opts) {
    const o = Object.assign({}, opts || {}, { method: 'PUT', url: url, body: body });
    return this._client.request(o);
  }

  del(url, opts) {
    const o = Object.assign({}, opts || {}, { method: 'DELETE', url: url });
    return this._client.request(o);
  }

  async fetchJSON(url, opts) {
    const o = Object.assign({ maxJSONBytes: this._client.maxJSONBytes }, opts || {});
    const res = await this.get(url, o);
    const cap = typeof o.maxJSONBytes === 'number' && o.maxJSONBytes > 0 ? o.maxJSONBytes : this._client.maxJSONBytes;
    if (!res || !res.body) return { value: null, meta: { status: res ? res.status : 0, headers: res ? res.headers : {} }, timings: res ? res.timings : {}, attempts: res ? res.attempts : 0, fromCache: res ? res.fromCache : false };

    if (res.body.length > cap) {
      const err = new Error('JSON body exceeds maxJSONBytes: ' + String(cap));
      err.code = 'EJSONSIZE';
      throw err;
    }

    // JSONC stripper (simple state machine)
    const src = res.body.toString('utf8');
    let out = '';
    let i = 0;
    let inStr = false;
    let esc = false;
    while (i < src.length) {
      const ch = src[i];
      if (inStr === true) {
        out += ch;
        if (esc === true) {
          esc = false;
        } else if (ch === '\\') {
          esc = true;
        } else if (ch === '"') {
          inStr = false;
        }
        i += 1;
        continue;
      }
      if (ch === '"') {
        inStr = true; out += ch; i += 1; continue;
      }
      if (ch === '/' && src[i + 1] === '/') {
        // line comment
        while (i < src.length && src[i] !== '\n') i += 1;
        continue;
      }
      if (ch === '/' && src[i + 1] === '*') {
        // block comment
        i += 2;
        while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) i += 1;
        i += 2;
        continue;
      }
      out += ch;
      i += 1;
    }

    const value = JSON.parse(out);
    return { value: value, meta: { status: res.status, headers: res.headers }, timings: res.timings, attempts: res.attempts, fromCache: res.fromCache };
  }

  async fetchNDJSON(url, onItem, opts) {
    const res = await this.get(url, Object.assign({ headers: { accept: 'application/x-ndjson' } }, opts || {}));
    if (!res || !res.body) return { done: true, attempts: res ? res.attempts : 0 };
    // Convert buffer to a Readable stream for parser
   // moved import for { Readable }
    const readable = new Readable();
    readable._read = function () {};
    readable.push(res.body);
    readable.push(null);
    await parseNDJSONStream(readable, onItem, { maxLineBytes: (opts && opts.maxLineBytes) ? opts.maxLineBytes : (1024 * 1024) });
    return { done: true, attempts: res.attempts };
  }

  fetchSSE(url, handlers, opts) {
    const o = Object.assign({}, opts || {});
    o.hooks = this._hooks;
    return fetchSSE(url, handlers || {}, o);
  }

  async download(url, destPath, opts) {
    const res = await this.get(url, Object.assign({}, opts || {}));
    if (!res || !res.body) return { ok: false, status: res ? res.status : 0 };
    await new Promise(function (resolve, reject) {
      fs.promises.mkdir(require('path').dirname(destPath), { recursive: true })
        .then(function () {
          const ws = fs.createWriteStream(destPath);
          ws.on('error', reject);
          ws.on('finish', resolve);
          ws.write(res.body);
          ws.end();
        })
        .catch(reject);
    });
    let sha256 = null;
    if (opts && opts.sha256 === true) {
      const h = createHash('sha256');
      h.update(res.body);
      sha256 = h.digest('hex');
    }
    return { ok: true, status: res.status, bytes: res.body.length, sha256: sha256 };
  }

  async upload(url, src, opts) {
    const o = Object.assign({}, opts || {});
    let body = null;
    if (Buffer.isBuffer(src) === true) body = src;
    else if (typeof src.pipe === 'function') body = src;
    else body = Buffer.from(String(src), 'utf8');
    const res = await this.post(url, body, o);
    return res;
  }

  createWebhookServer(serverOpts) {
    return createWebhookServer(serverOpts || {});
  }

  hooks(h) {
    const entries = Object.keys(h || {});
    for (let i = 0; i < entries.length; i += 1) {
      const name = entries[i];
      const fn = h[name];
      if (typeof fn === 'function') this._hooks.add(name, fn, 0);
    }
    return this;
  }

  use(plugin, opts) {
    if (typeof plugin === 'function') {
      try { plugin(this, opts || {}); } catch (_) {}
    }
    return this;
  }

  stats() {
    return {
      inflight: 0,
      cache: typeof this._client.cache.store.size === 'number' ? this._client.cache.store.size : 0,
      rate: { buckets: this._client.tokenBuckets.size },
      circuits: this._client.circuits.size,
      metrics: this._client.metrics.snapshot()
    };
  }

  close() {
    if (this._closed === true) return;
    this._closed = true;
    this._client.close();
    this.removeAllListeners();
  }
}

export default {  HttpService, createWebhookServer, InMemoryCache, fetchSSE  };
export {  HttpService, createWebhookServer, InMemoryCache, fetchSSE  }; 


