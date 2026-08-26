'use strict';
import http from "http";
import https from "https";
import { URL } from "url";



// src/submodules/config/remotes/sse/index.js
// moved import for http// moved import for https// moved import for { URL }

function createSSE(spec, onEvent) {
  let closed = false;
  let req = null;
  let lastEventId = '';
  let reconnectDelay = 3000;

  function connect() {
    if (closed === true) { return; }
    const url = new URL(spec.url);
    const lib = url.protocol === 'https:' ? https : http;
    const headers = Object.assign({}, spec.headers || {});
    if (lastEventId) { headers['Last-Event-ID'] = lastEventId; }
    req = lib.request(url, { method: 'GET', headers }, function (res) {
      if ((res.statusCode || 0) >= 400) {
        res.resume();
        scheduleReconnect();
        return;
      }
      res.setEncoding('utf8');
      let buf = '';
      res.on('data', function (chunk) {
        buf += chunk;
        let idx;
        while ((idx = buf.indexOf('\n\n')) !== -1) {
          const frame = buf.slice(0, idx);
          buf = buf.slice(idx + 2);
          handleFrame(frame);
        }
      });
      res.on('end', scheduleReconnect);
    });
    req.on('error', scheduleReconnect);
    req.end();
  }

  function handleFrame(frame) {
    const lines = frame.split('\n');
    let event = 'message';
    let id = '';
    let data = '';
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i].trim();
      if (line.startsWith('event:')) { event = line.slice(6).trim(); }
      else if (line.startsWith('id:')) { id = line.slice(3).trim(); }
      else if (line.startsWith('data:')) { data += line.slice(5) + '\n'; }
    }
    if (id) { lastEventId = id; }
    try {
      const json = data ? JSON.parse(data) : null;
      onEvent({ event, id, data: json });
    } catch (_e) { /* ignore parse */ }
  }

  function scheduleReconnect() {
    if (closed === true) { return; }
    setTimeout(connect, reconnectDelay + Math.floor(Math.random() * 500));
    reconnectDelay = Math.min(30000, reconnectDelay * 2);
  }

  function start() { connect(); }
  function stop() {
    closed = true;
    try { if (req) { req.destroy(); } } catch (_e) { /* ignore */ }
  }

  return { start, stop };
}

export default { createSSE };
export  { createSSE };


