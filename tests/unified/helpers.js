'use strict';

import http from 'node:http';
import net from 'node:net';
import { once } from 'node:events';

export function httpRequest(port, path = '/', options = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path, method: options.method || 'GET', headers: options.headers || {} }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolve({ statusCode: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.once('error', reject);
    if (options.body != null) req.end(options.body); else req.end();
  });
}

export function rawTcp(port, writes, options = {}) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: '127.0.0.1', port });
    const chunks = [];
    const timeout = setTimeout(() => { socket.destroy(); reject(new Error('rawTcp timeout')); }, options.timeoutMs || 3_000);
    timeout.unref?.();
    socket.on('data', (chunk) => chunks.push(chunk));
    socket.once('error', reject);
    socket.once('end', () => { clearTimeout(timeout); resolve(Buffer.concat(chunks)); });
    socket.once('close', () => {
      if (options.resolveOnClose) { clearTimeout(timeout); resolve(Buffer.concat(chunks)); }
    });
    socket.once('connect', async () => {
      try {
        for (const entry of writes) {
          const [chunk, waitMs = 0] = Array.isArray(entry) ? entry : [entry, 0];
          socket.write(chunk);
          if (waitMs) await new Promise((done) => setTimeout(done, waitMs));
        }
        if (options.end !== false) socket.end();
      } catch (error) { socket.destroy(); reject(error); }
    });
  });
}

export async function listenServer(server, port, host = '127.0.0.1') {
  server.listen(port, host);
  await once(server, 'listening');
  return server.address();
}

export function closeNodeServer(server) {
  return new Promise((resolve) => { try { server.close(() => resolve()); } catch { resolve(); } });
}
