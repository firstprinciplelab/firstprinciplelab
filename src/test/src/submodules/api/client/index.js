'use strict';
const http = require('node:http');
const https = require('node:https');
const { URL } = require('node:url');

function request(method, urlStr, { headers, body, retries = 2, timeout = 5000 } = {}) {
  const url = new URL(urlStr);
  const mod = url.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const req = mod.request({
      method, hostname: url.hostname, port: url.port, path: url.pathname + url.search, headers: headers || {}
    }, (res) => {
      const chunks = [];
      res.on('data', (c)=>chunks.push(c));
      res.on('end', ()=>{
        const buf = Buffer.concat(chunks);
        resolve({ status: res.statusCode || 0, headers: res.headers, body: buf });
      });
    });
    req.setTimeout(timeout, ()=>{ req.destroy(new Error('timeout')); });
    req.on('error', async (e) => {
      if (retries > 0) {
        resolve(request(method, urlStr, { headers, body, retries: retries - 1, timeout }));
      } else { reject(e); }
    });
    if (body) { req.write(body); }
    req.end();
  });
}

module.exports = { request };
