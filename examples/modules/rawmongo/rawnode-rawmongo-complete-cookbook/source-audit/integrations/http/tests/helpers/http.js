'use strict';

import http from 'node:http';
import net from 'node:net';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export async function startApp(app, options = {}) {
  const server = app.listen({ port: 0, host: '127.0.0.1', ...options });
  if (!server.listening) await once(server, 'listening');
  const address = server.address();
  return {
    app,
    server,
    host: '127.0.0.1',
    port: address.port,
    url: `http://127.0.0.1:${address.port}`,
    request: (requestOptions = {}) => request({ host: '127.0.0.1', port: address.port, ...requestOptions }),
    raw: (payload, rawOptions = {}) => rawRequest({ host: '127.0.0.1', port: address.port, payload, ...rawOptions }),
    async close(closeOptions = {}) {
      await app.close({ timeoutMs: 2_000, ...closeOptions });
    },
  };
}

export function request(options = {}) {
  const {
    body = null,
    timeoutMs = 5_000,
    signal,
    ...requestOptions
  } = options;
  return new Promise((resolve, reject) => {
    const req = http.request({ method: 'GET', path: '/', ...requestOptions, signal }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        const buffer = chunks.length === 0 ? Buffer.alloc(0) : Buffer.concat(chunks);
        resolve({
          status: res.statusCode,
          statusMessage: res.statusMessage,
          headers: res.headers,
          rawHeaders: res.rawHeaders,
          trailers: res.trailers,
          body: buffer.toString('utf8'),
          buffer,
          json() { return buffer.length ? JSON.parse(buffer.toString('utf8')) : null; },
        });
      });
    });
    req.on('error', reject);
    req.setTimeout(timeoutMs, () => req.destroy(Object.assign(new Error(`HTTP test request timed out after ${timeoutMs}ms`), { code: 'TEST_REQUEST_TIMEOUT' })));
    if (body != null) req.write(body);
    req.end();
  });
}

export function rawRequest({ host = '127.0.0.1', port, payload, timeoutMs = 5_000, end = true } = {}) {
  return new Promise((resolve, reject) => {
    const socket = net.connect({ host, port });
    const chunks = [];
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(Buffer.concat(chunks).toString('latin1'));
    };
    socket.setTimeout(timeoutMs, () => {
      if (chunks.length) return finish();
      reject(Object.assign(new Error(`Raw HTTP test timed out after ${timeoutMs}ms`), { code: 'TEST_RAW_TIMEOUT' }));
      socket.destroy();
    });
    socket.on('connect', () => {
      socket.write(payload);
      if (end) socket.end();
    });
    socket.on('data', (chunk) => chunks.push(chunk));
    socket.on('end', finish);
    socket.on('close', finish);
    socket.on('error', (error) => {
      if (settled && ['ECONNRESET', 'EPIPE'].includes(error.code)) return;
      reject(error);
    });
  });
}

export async function withTempDir(callback) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rawnode-http-'));
  try { return await callback(root); }
  finally { await rm(root, { recursive: true, force: true }); }
}

export function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }
