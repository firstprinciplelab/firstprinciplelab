#!/usr/bin/env node
'use strict';

const origin = argument('--origin') || 'http://127.0.0.1:3000';
const token = argument('--token') || 'dev-token';
const timeoutMs = Number(argument('--timeout')) || 10_000;

const result = { ok: true, origin, http: Object.create(null), websocket: null, at: new Date().toISOString() };
for (const path of ['/chat/health', '/chat/protocol', '/chat/showcase/data']) {
  try {
    const response = await deadline(fetch(new URL(path, origin), { headers: { accept: 'application/json' }, credentials: 'include' }), timeoutMs);
    const text = await response.text();
    let body = null;
    try { body = JSON.parse(text); } catch { body = text.slice(0, 2_048); }
    result.http[path] = { ok: response.ok, status: response.status, body };
    if (!response.ok && path !== '/chat/showcase/data') result.ok = false;
  } catch (error) {
    result.http[path] = { ok: false, error: serialize(error) };
    result.ok = false;
  }
}

if (typeof WebSocket === 'function') {
  try { result.websocket = await websocketProbe(origin, token, timeoutMs); }
  catch (error) { result.websocket = { ok: false, error: serialize(error) }; result.ok = false; }
} else {
  result.websocket = { ok: null, skipped: true, reason: 'Global WebSocket is unavailable in this Node.js runtime.' };
}

console.log(JSON.stringify(result, null, 2));
process.exitCode = result.ok ? 0 : 1;

async function websocketProbe(httpOrigin, authToken, timeout) {
  const url = new URL(httpOrigin);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  url.pathname = '/realtime';
  url.searchParams.set('nsp', '/chat');
  if (authToken) url.searchParams.set('token', authToken);
  const socket = new WebSocket(url);
  const events = [];
  await deadline(new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', () => reject(new Error('WebSocket connection failed.')), { once: true });
  }), timeout);
  const ready = await deadline(new Promise((resolve, reject) => {
    socket.addEventListener('message', (event) => {
      let packet;
      try { packet = JSON.parse(String(event.data)); } catch { return; }
      events.push(packet);
      if (Array.isArray(packet) && packet[0] === 'chat:ready') resolve(packet[1]);
    });
    socket.addEventListener('close', () => reject(new Error('WebSocket closed before chat:ready.')), { once: true });
  }), timeout);
  socket.close(1000, 'doctor-complete');
  return { ok: true, url: url.toString().replace(/token=[^&]+/u, 'token=[REDACTED]'), ready, events: events.length };
}

function argument(name) { const prefix = `${name}=`; const exact = process.argv.indexOf(name); if (exact >= 0) return process.argv[exact + 1] || null; const match = process.argv.find((item) => item.startsWith(prefix)); return match ? match.slice(prefix.length) : null; }
function deadline(promise, ms) { let timer; return Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`Operation timed out after ${ms}ms.`)), ms); timer.unref?.(); })]).finally(() => clearTimeout(timer)); }
function serialize(error) { return { name: error?.name || 'Error', code: error?.code || null, message: error?.message || String(error) }; }
