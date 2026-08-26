'use strict';
import http from "http";
import https from "https";
import { URL } from "url";



// src/submodules/config/remotes/pull/index.js
// moved import for http// moved import for https// moved import for { URL }

function fetchOnce(urlStr, headers, timeoutMs) {
  return new Promise(function (resolve, reject) {
    let aborted = false;
    const url = new URL(urlStr);
    const lib = url.protocol === 'https:' ? https : http;
    const req = lib.request(url, {
      method: 'GET',
      headers: headers || {},
      timeout: (typeof timeoutMs === 'number' ? timeoutMs : 10000)
    }, function (res) {
      const code = res.statusCode || 0;
      const hdrs = res.headers || {};
      if (code === 304) {
        resolve({ code, headers: hdrs, body: null });
        res.resume();
        return;
      }
      const chunks = [];
      let total = 0;
      res.on('data', function (c) { total += c.length; chunks.push(c); });
      res.on('end', function () {
        if (aborted === true) { return; }
        const buf = Buffer.concat(chunks);
        resolve({ code, headers: hdrs, body: buf.toString('utf8') });
      });
    });
    req.on('timeout', function () { aborted = true; req.destroy(new Error('timeout')); });
    req.on('error', reject);
    req.end();
  });
}

function createPullRemote(spec, apply) {
  let etag = '';
  let lastModified = '';
  let closed = false;
  let timer = null;
  let delay = Math.max(5000, Number(spec.intervalMs || 30000));
  const name = String(spec.name || 'pull');

  async function tick() {
    if (closed === true) { return; }
    const headers = Object.assign({}, spec.headers || {});
    if (etag) { headers['If-None-Match'] = etag; }
    if (lastModified) { headers['If-Modified-Since'] = lastModified; }
    try {
      const res = await fetchOnce(spec.url, headers, spec.timeoutMs);
      if (res.code === 200 && typeof res.body === 'string') {
        etag = res.headers.etag || etag;
        lastModified = res.headers['last-modified'] || lastModified;
        let data = null;
        try { data = JSON.parse(res.body); } catch (_e) { data = null; }
        if (data !== null) {
          await apply({ name, data, headers: res.headers });
        }
      }
    } catch (_e) {
      // best-effort; backoff jitter
    } finally {
      if (closed === false) {
        const jitter = Math.floor(Math.random() * (delay * 0.2));
        timer = setTimeout(tick, delay + jitter);
      }
    }
  }

  function start() { if (closed === false && timer === null) { timer = setTimeout(tick, 10); } }
  function stop() {
    closed = true;
    if (timer !== null) { clearTimeout(timer); timer = null; }
  }
  async function syncNow() { await tick(); }

  return { start, stop, syncNow };
}

export default { createPullRemote };
export  { createPullRemote };


