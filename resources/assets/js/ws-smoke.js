
'use strict';

import { RawSocketClient } from '#ws';

/* -------------------------------------------------------------------------- */
/* Configuration                                                              */
/* -------------------------------------------------------------------------- */

const configNode = document.getElementById('ws-smoke-config');
const config = readConfig(configNode);

const timeoutMs = boundedInteger(
  config.timeoutMs,
  5_000,
  500,
  30_000,
);

const namespace = String(config.namespace || '/chat');
const path = normalizePath(config.path || '/realtime');

const scheme = window.location.protocol === 'https:'
  ? 'wss:'
  : 'ws:';

const endpoint = `${scheme}//${window.location.host}${path}`;

/* -------------------------------------------------------------------------- */
/* DOM references                                                             */
/* -------------------------------------------------------------------------- */

const endpointNode = document.getElementById('ws-smoke-endpoint');
const namespaceNode = document.getElementById('ws-smoke-namespace');
const socketIdNode = document.getElementById('ws-smoke-socket-id');
const logNode = document.getElementById('ws-smoke-log');
const runButton = document.getElementById('ws-smoke-run');

endpointNode.textContent = endpoint;
namespaceNode.textContent = namespace;

/* -------------------------------------------------------------------------- */
/* Client                                                                     */
/* -------------------------------------------------------------------------- */

const query = {};

if (config.token) {
  query.token = String(config.token);
}

const socket = new RawSocketClient(endpoint, {
  autoConnect: false,
  namespace,
  query,

  /*
   * Keep the proof deterministic and fail visibly.
   */
  reconnection: false,
  offlineQueue: false,
  timeout: timeoutMs,
  ackTimeout: timeoutMs,
  debug: true,
});

/* -------------------------------------------------------------------------- */
/* Runtime state                                                              */
/* -------------------------------------------------------------------------- */

let sequence = 0;
let running = false;
let serverPushReceived = false;
let pushDeadline = null;

/* -------------------------------------------------------------------------- */
/* Socket lifecycle                                                           */
/* -------------------------------------------------------------------------- */

socket.on('connect', () => {
  setCheck(
    'transport',
    'passed',
    'Transport opened on the provider-owned WebSocket runtime.',
  );

  socketIdNode.textContent = socket.id || socket.sid || 'open';

  log(
    'transport opened',
    socket.snapshot?.() || {
      connected: socket.connected,
    },
  );

  clearTimeout(pushDeadline);

  pushDeadline = setTimeout(() => {
    if (serverPushReceived) return;

    setCheck(
      'server',
      'failed',
      'No smoke:server event arrived. The transport opened, but the backend WsRouter connection route did not execute on this socket.',
    );

    log('server push timeout', {
      code: 'WS_SMOKE_SERVER_PUSH_TIMEOUT',
      timeoutMs,
    });
  }, timeoutMs);
});

socket.on('disconnect', (details) => {
  runButton.disabled = true;

  if (checkStatus('transport') !== 'failed') {
    setCheck(
      'transport',
      'failed',
      'The WebSocket disconnected.',
    );
  }

  log('transport disconnected', details);
});

socket.on('error', (error, details) => {
  setCheck(
    'transport',
    'failed',
    error?.message || 'RawSocketClient reported an error.',
  );

  log('client error', {
    error: safeError(error),
    details,
  });
});

/* -------------------------------------------------------------------------- */
/* Application events                                                         */
/* -------------------------------------------------------------------------- */

socket.on('smoke:server', (payload) => {
  serverPushReceived = true;
  clearTimeout(pushDeadline);

  setCheck(
    'server',
    'passed',
    'smoke:server arrived from the backend WsRouter connection route.',
  );

  log('server → browser', payload);

  /*
   * Wait for the backend push before sending the command. At this point the
   * WsRouter connection callback has run and the per-event handlers have
   * been installed on the server socket.
   */
  void runEcho('automatic');
});

socket.on('smoke:reply', (payload) => {
  setCheck(
    'reply',
    'passed',
    'smoke:reply arrived from the backend command handler.',
  );

  log('server → browser reply', payload);
});

/* -------------------------------------------------------------------------- */
/* User actions                                                               */
/* -------------------------------------------------------------------------- */

runButton.addEventListener('click', () => {
  void runEcho('manual');
});

/* -------------------------------------------------------------------------- */
/* Smoke command                                                              */
/* -------------------------------------------------------------------------- */

async function runEcho(source = 'manual') {
  if (running) return;

  if (!socket.connected) {
    setCheck(
      'command',
      'failed',
      'Cannot send smoke:echo because the transport is not open.',
    );

    return;
  }

  running = true;
  runButton.disabled = true;

  const payload = {
    message: 'Hello from RawNode RawSocketClient.',
    source,
    sequence: ++sequence,
    browserAt: new Date().toISOString(),
  };

  setCheck(
    'command',
    'running',
    'Sending smoke:echo to the backend WsRouter…',
  );

  setCheck(
    'ack',
    'running',
    'Waiting for the required acknowledgement…',
  );

  log('browser → server', payload);

  try {
    const acknowledgement = await socket
      .timeout(timeoutMs)
      .emitWithAck('smoke:echo', payload);

    if (acknowledgement?.ok === false) {
      const error = new Error(
        acknowledgement?.error?.message
        || acknowledgement?.message
        || 'The server rejected smoke:echo.',
      );

      error.code = acknowledgement?.error?.code
        || acknowledgement?.code
        || 'WS_SMOKE_REJECTED';

      throw error;
    }

    setCheck(
      'command',
      'passed',
      'smoke:echo was sent through RawSocketClient.',
    );

    setCheck(
      'ack',
      'passed',
      'The required acknowledgement returned successfully.',
    );

    log('server acknowledgement', acknowledgement);
  } catch (error) {
    setCheck(
      'command',
      'failed',
      error?.message || 'smoke:echo failed.',
    );

    setCheck(
      'ack',
      'failed',
      error?.message || 'The required acknowledgement failed.',
    );

    log('round-trip error', safeError(error));
  } finally {
    running = false;
    runButton.disabled = !socket.connected;
  }
}

/* -------------------------------------------------------------------------- */
/* UI helpers                                                                 */
/* -------------------------------------------------------------------------- */

function setCheck(name, status, message) {
  const item = document.querySelector(
    `[data-check="${cssEscape(name)}"]`,
  );

  if (!item) return;

  item.dataset.status = status;

  const messageNode = item.querySelector('[data-check-message]');

  if (messageNode) {
    messageNode.textContent = String(message || status);
  }
}

function checkStatus(name) {
  return document.querySelector(
    `[data-check="${cssEscape(name)}"]`,
  )?.dataset?.status || 'waiting';
}

function log(label, value) {
  const line = `${new Date().toLocaleTimeString()} · ${label}: ${format(value)}`;

  logNode.textContent = `${logNode.textContent}\n\n${line}`.trim();
  logNode.scrollTop = logNode.scrollHeight;
}

/* -------------------------------------------------------------------------- */
/* Configuration helpers                                                      */
/* -------------------------------------------------------------------------- */

function readConfig(node) {
  try {
    const value = JSON.parse(node?.textContent || '{}');

    return value && typeof value === 'object'
      ? value
      : {};
  } catch (error) {
    throw Object.assign(
      new Error('Invalid ws-smoke page configuration.'),
      {
        code: 'WS_SMOKE_CONFIG_INVALID',
        cause: error,
      },
    );
  }
}

function normalizePath(value) {
  const pathValue = String(value || '/realtime').trim();

  return pathValue.startsWith('/')
    ? pathValue
    : `/${pathValue}`;
}

function boundedInteger(value, fallback, minimum, maximum) {
  const number = Number(value);

  if (!Number.isFinite(number)) {
    return fallback;
  }

  return Math.max(
    minimum,
    Math.min(maximum, Math.trunc(number)),
  );
}

/* -------------------------------------------------------------------------- */
/* Serialization helpers                                                      */
/* -------------------------------------------------------------------------- */

function safeError(error) {
  return {
    name: String(error?.name || 'Error'),

    code: error?.code == null
      ? null
      : String(error.code),

    message: String(
      error?.message
      || error
      || 'Unknown error',
    ),
  };
}

function format(value) {
  if (value === undefined) {
    return 'undefined';
  }

  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function cssEscape(value) {
  if (globalThis.CSS?.escape) {
    return CSS.escape(String(value));
  }

  return String(value).replace(
    /[^A-Za-z0-9_-]/gu,
    '\\$&',
  );
}

/* -------------------------------------------------------------------------- */
/* Boot                                                                       */
/* -------------------------------------------------------------------------- */

socket.connect();

window.rawnodeWsSmoke = Object.freeze({
  socket,
  run: runEcho,
});

