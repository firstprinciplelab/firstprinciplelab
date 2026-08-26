#!/usr/bin/env node
'use strict';

import process from 'node:process';
import { randomUUID } from 'node:crypto';

const origin = new URL(option('origin') || 'http://127.0.0.1:3000');
const timeoutMs = integer(option('timeout'), 15_000, 1_000, 120_000);
const room = String(option('room') || 'general');
const token = option('token') || process.env.WS_DEMO_TOKEN || null;

const report = {
  origin: origin.origin,
  http: null,
  websocket: null,
  ok: false,
  at: new Date().toISOString(),
};

try {
  report.http = await inspectHttp();
  report.websocket = await inspectWebSocket(report.http);
  report.ok = report.http.ok === true && report.websocket.ok === true;
} catch (error) {
  report.error = serializeError(error);
}

process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
process.exitCode = report.ok ? 0 : 1;

async function inspectHttp() {
  const response = await withTimeout(
    fetch(new URL('/chat/protocol', origin), {
      headers: { accept: 'application/json' },
    }),
    timeoutMs,
    'HTTP protocol inspection timed out.',
  );

  const body = await response.json().catch(() => null);

  return {
    ok: response.ok && body?.protocol === 'ws' && body?.namespace === '/chat',
    status: response.status,
    body,
  };
}

async function inspectWebSocket(httpResult) {
  if (typeof WebSocket !== 'function') {
    throw new Error('This Node.js runtime does not expose the global WebSocket client.');
  }

  const path = String(
    httpResult?.body?.chat?.config?.websocket?.path
    || process.env.WS_PATH
    || '/realtime',
  );

  const url = new URL(path, origin);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  url.searchParams.set('nsp', '/chat');
  url.searchParams.set('clientId', `doctor:${randomUUID()}`);
  url.searchParams.set('displayName', 'Chat Doctor');
  if (token) url.searchParams.set('token', token);

  const socket = new WebSocket(url);
  const messages = [];
  const pending = new Map();
  let nextAckId = 1;
  let ready = null;

  const result = await withTimeout(
    new Promise((resolve, reject) => {
      socket.addEventListener('error', () => {
        reject(Object.assign(new Error('WebSocket connection failed.'), {
          code: 'CHAT_DOCTOR_WS_ERROR',
        }));
      });

      socket.addEventListener('close', (event) => {
        if (!ready) {
          reject(Object.assign(new Error(
            `WebSocket closed before chat:ready (${event.code}: ${event.reason || 'no reason'}).`,
          ), {
            code: 'CHAT_DOCTOR_WS_CLOSED',
          }));
        }
      });

      socket.addEventListener('message', async (event) => {
        let packet;
        try {
          packet = JSON.parse(String(event.data));
        } catch {
          return;
        }

        messages.push(packet);
        if (!Array.isArray(packet)) return;

        const [name, first, second] = packet;
        if (name === '__ack__') {
          const canonical = Number.isInteger(first);
          const id = canonical ? first : second;
          const payload = canonical ? second : first;
          const callback = pending.get(id);
          pending.delete(id);
          callback?.resolve(payload);
          return;
        }

        if (name !== 'chat:ready') return;
        ready = first;

        try {
          const roomList = await request('room:list', { search: '', limit: 10 });
          const joined = await request('room:join', {
            room,
            historyLimit: 5,
          });

          resolve({
            ok: Boolean(ready?.socketId && roomList?.rooms && joined?.joined),
            url: url.toString().replace(/token=[^&]+/u, 'token=[redacted]'),
            ready,
            roomListCount: roomList?.rooms?.length || 0,
            joined: joined?.room?.slug || joined?.room || room,
            historyCount: joined?.history?.messages?.length || 0,
            packetsReceived: messages.length,
          });
          socket.close(1000, 'doctor complete');
        } catch (error) {
          reject(error);
        }
      });

      function request(eventName, payload) {
        const id = nextAckId++;
        return new Promise((resolveRequest, rejectRequest) => {
          const timer = setTimeout(() => {
            pending.delete(id);
            rejectRequest(Object.assign(
              new Error(`ACK timeout for ${eventName}.`),
              { code: 'CHAT_DOCTOR_ACK_TIMEOUT' },
            ));
          }, Math.min(timeoutMs, 10_000));
          timer.unref?.();

          pending.set(id, {
            resolve(value) {
              clearTimeout(timer);
              if (value?.ok === false) {
                rejectRequest(Object.assign(
                  new Error(value.message || `${eventName} was rejected.`),
                  { code: value.code || 'CHAT_DOCTOR_COMMAND_REJECTED' },
                ));
                return;
              }
              resolveRequest(value);
            },
          });

          socket.send(JSON.stringify([eventName, payload, id]));
        });
      }
    }),
    timeoutMs,
    'WebSocket chat protocol inspection timed out.',
  );

  return result;
}

function withTimeout(promise, milliseconds, message) {
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      const timer = setTimeout(() => reject(Object.assign(
        new Error(message),
        { code: 'CHAT_DOCTOR_TIMEOUT' },
      )), milliseconds);
      timer.unref?.();
    }),
  ]);
}

function integer(value, fallback, minimum, maximum) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= minimum && parsed <= maximum
    ? parsed
    : fallback;
}

function serializeError(error) {
  return {
    name: error?.name || 'Error',
    code: error?.code || null,
    message: error?.message || String(error),
  };
}

function option(name) {
  const prefix = `--${name}=`;
  const exact = process.argv.find((value) => value.startsWith(prefix));
  if (exact) return exact.slice(prefix.length);
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : null;
}
