#!/usr/bin/env node
'use strict';

import {
  RawSocketClient,
} from '#ws';

const origin = String(
  argument('--origin') ||
  process.env.CHAT_DOCTOR_ORIGIN ||
  'http://localhost:3000',
).replace(/\/+$/u, '');

const httpPath = String(
  argument('--http-path') ||
  '/chat/protocol',
);

const websocketPath = String(
  argument('--ws-path') ||
  '/realtime',
);

const namespace = String(
  argument('--namespace') ||
  '/chat',
);

const timeoutMs = Math.max(
  2_000,
  Number(argument('--timeout') || 15_000),
);

const protocolUrl = new URL(httpPath, `${origin}/`);
const websocketUrl = new URL(
  websocketPath,
  `${origin.replace(/^http/u, 'ws')}/`,
);

const report = {
  origin,
  protocolUrl: protocolUrl.toString(),
  websocketUrl: websocketUrl.toString(),
  namespace,
  http: null,
  websocket: null,
};

try {
  const response = await fetch(protocolUrl, {
    headers: {
      accept: 'application/json',
    },
  });

  const body = await response.json().catch(() => null);

  report.http = {
    status: response.status,
    ok: response.ok,
    body,
  };
} catch (error) {
  report.http = {
    ok: false,
    error: serializeError(error),
  };
}

const identity = {
  clientId: `doctor:${Date.now()}`,
  displayName: 'Chat Doctor',
};

const socket = new RawSocketClient(
  websocketUrl.toString(),
  {
    autoConnect: false,
    namespace,
    query: identity,
    reconnection: false,
    timeout: timeoutMs,
    ackTimeout: timeoutMs,
    offlineQueue: false,
    browserEvents: false,
  },
);

const events = [];

for (const name of [
  'connect',
  'open',
  'hello',
  'chat:ready',
  'rawnode:error',
  'chat:error',
  'error',
  'disconnect',
  'close',
]) {
  socket.on(name, (...args) => {
    events.push({
      name,
      args: args.map(safeValue),
      at: new Date().toISOString(),
    });
  });
}

try {
  const ready = waitForEvent(
    socket,
    'chat:ready',
    timeoutMs,
  );

  socket.connect();

  const readyPayload = await ready;

  const joined = await socket
    .timeout(timeoutMs)
    .emitWithAck(
      'room:join',
      {
        room: 'general',
        historyLimit: 5,
      },
    );

  report.websocket = {
    ok: true,
    socketId:
      readyPayload?.socketId ||
      socket.id ||
      null,
    ready: safeValue(readyPayload),
    joined: safeValue(joined),
    events,
    snapshot: safeValue(socket.snapshot?.()),
  };
} catch (error) {
  report.websocket = {
    ok: false,
    error: serializeError(error),
    events,
    state: socket.state,
    active: socket.active,
    connected: socket.connected,
    snapshot: safeValue(socket.snapshot?.()),
  };
} finally {
  socket.destroy();
}

process.stdout.write(
  `${JSON.stringify(report, null, 2)}\n`,
);

if (
  report.http?.ok !== true ||
  report.websocket?.ok !== true
) {
  process.exitCode = 1;
}

function argument(name) {
  const index = process.argv.indexOf(name);
  if (index === -1) return null;
  return process.argv[index + 1] || null;
}

function waitForEvent(socket, eventName, timeout) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(Object.assign(
        new Error(
          `Timed out waiting for ${eventName} after ${timeout} ms.`,
        ),
        { code: 'CHAT_DOCTOR_TIMEOUT' },
      ));
    }, timeout);

    const onEvent = (payload) => {
      cleanup();
      resolve(payload);
    };

    const onError = (payload) => {
      const value = payload?.error || payload;
      if (eventName === 'chat:ready') {
        cleanup();
        reject(normalizeError(value));
      }
    };

    const cleanup = () => {
      clearTimeout(timer);
      socket.off(eventName, onEvent);
      socket.off('rawnode:error', onError);
      socket.off('chat:error', onError);
    };

    socket.on(eventName, onEvent);
    socket.on('rawnode:error', onError);
    socket.on('chat:error', onError);
  });
}

function normalizeError(value) {
  if (value instanceof Error) return value;

  return Object.assign(
    new Error(value?.message || 'RawNode chat route failed.'),
    value && typeof value === 'object'
      ? value
      : {},
  );
}

function serializeError(error) {
  return {
    name: error?.name || 'Error',
    code: error?.code || null,
    message: error?.message || String(error),
    details: safeValue(error?.details),
  };
}

function safeValue(value) {
  if (value == null) return value;

  try {
    return JSON.parse(JSON.stringify(value));
  } catch {
    return String(value);
  }
}
