'use strict';

import {
  RawSocketClient,
} from '#ws';

import routes
  from './routes/ws.js';

const root =
  document.querySelector(
    '[data-realtime-smoke]',
  );

if (!root) {
  throw new Error(
    'RawNode realtime smoke-test root is missing.',
  );
}

const config = readConfig();
const ui = createUi(root);

const scheme =
  window.location.protocol === 'https:'
    ? 'wss'
    : 'ws';

const endpoint =
  `${scheme}://${window.location.host}` +
  String(config.path || '/realtime');

const app = {
  ui,
  socket: null,
  sequence: 0,
  runEcho: null,
  diagnosticsPromise: null,
};

const socket = new RawSocketClient(
  endpoint,
  {
    autoConnect: false,
    namespace:
      config.namespace ||
      '/chat',

    query: {
      token:
        config.token ||
        undefined,

      userId:
        'realtime-smoke-browser',
    },

    reconnection: true,
    reconnectionAttempts: 5,
    reconnectionDelay: 250,
    reconnectionDelayMax: 2_000,
    ackTimeout: 5_000,
    offlineQueue: false,
    maxBufferedAmount: 512 * 1024,
    debug: true,
  },
);

app.socket = socket;

app.runEcho = async (
  source = 'manual',
) => {
  if (!socket.connected) {
    ui.fail(
      'browserCommand',
      'The WebSocket transport is not open.',
    );

    return null;
  }

  const payload = {
    message:
      'Hello from RawNode frontend WebSocket routing.',
    source,
    sequence:
      ++app.sequence,
    browserAt:
      new Date().toISOString(),
  };

  ui.pending(
    'browserCommand',
    'Sending named route ws.smoke.echo…',
  );

  ui.showPayload(
    'browserCommandPayload',
    payload,
  );

  ui.log(
    'browser → backend',
    {
      route: config.route || 'ws.smoke.echo',
      wireEvent: 'smoke:echo',
      payload,
    },
  );

  try {
    const acknowledgement =
      await socket
        .route(
          config.route ||
          'ws.smoke.echo',
        )
        .request(payload, {
          timeoutMs: 5_000,
        });

    if (acknowledgement?.ok === false) {
      const error = Object.assign(
        new Error(
          acknowledgement.message ||
          acknowledgement.error?.message ||
          'The backend rejected the smoke command.',
        ),
        {
          code:
            acknowledgement.code ||
            acknowledgement.error?.code ||
            'SMOKE_REMOTE_REJECTION',
          details:
            acknowledgement.details ||
            acknowledgement.error?.details ||
            null,
        },
      );

      throw error;
    }

    ui.showPayload(
      'acknowledgement',
      acknowledgement,
    );

    ui.pass(
      'browserCommand',
      'Backend command route executed.',
    );

    ui.pass(
      'acknowledgement',
      'Required ACK completed the round trip.',
    );

    ui.log(
      'backend ACK → browser',
      acknowledgement,
    );

    return acknowledgement;
  } catch (error) {
    ui.fail(
      'browserCommand',
      error?.message ||
      String(error),
    );

    ui.fail(
      'acknowledgement',
      error?.code ||
      'ACK failed',
    );

    ui.log(
      'round-trip error',
      {
        name: error?.name,
        code: error?.code,
        message: error?.message,
        details: error?.details || null,
      },
    );

    return null;
  }
};

socket.useRoutes(
  routes,
  {
    app,
    required: true,
    strictManifest: false,
    enforceNamespace: true,
  },
);

/*
 * Log every application event before/alongside frontend route dispatch. This is
 * especially useful when an older backend graph is still emitting chat:ready.
 */
socket.onAny((event, ...args) => {
  ui.log(
    `raw inbound event: ${event}`,
    args.length <= 1
      ? args[0]
      : args,
  );
});

socket.on('chat:ready', (payload) => {
  ui.fail(
    'backendGraph',
    'A stale chat backend is active: received chat:ready instead of smoke:server.',
  );

  ui.log(
    'STALE_BACKEND_ROUTE_GRAPH',
    payload,
  );
});

socket.on('rawnode:error', (payload) => {
  ui.log(
    'rawnode:error',
    payload,
  );
});

socket.on('server:error', (payload) => {
  ui.log(
    '__rn:error',
    payload,
  );
});

socket.on('ack:timeout', (payload) => {
  ui.log(
    'ack:timeout',
    payload,
  );
});

socket.on('ack:unknown', (payload) => {
  ui.log(
    'ack:unknown',
    payload,
  );
});

socket.on('error', (error) => {
  ui.log(
    'transport/client error',
    {
      name: error?.name || null,
      code: error?.code || null,
      message: error?.message || String(error),
    },
  );
});

root
  .querySelector(
    '[data-run-smoke]',
  )
  ?.addEventListener(
    'click',
    () => {
      void app.runEcho(
        'manual',
      );
    },
  );

ui.setEndpoint(
  endpoint,
  config.namespace ||
  '/chat',
);

ui.setTransport(
  'connecting',
  null,
);

ui.log(
  'browser boot',
  {
    requestedEndpoint:
      endpoint,
    normalizedEndpoint:
      socket.io?.uri ||
      null,
    namespace:
      socket.options?.namespace ||
      null,
    query:
      socket.options?.query ||
      null,
    clientRoutes:
      socket.routeList(),
  },
);

app.diagnosticsPromise = inspectBackendGraph();
socket.connect();

window.rawnodeRealtimeSmoke = {
  socket,
  app,
  diagnostics: () => inspectBackendGraph(),
  run: () => app.runEcho('console'),
};

window.addEventListener(
  'beforeunload',
  () => {
    socket.destroy();
  },
  {
    once: true,
  },
);

async function inspectBackendGraph() {
  const url =
    config.diagnosticsUrl ||
    '/realtime-smoke/diagnostics';

  ui.pending(
    'backendGraph',
    'Inspecting the active server route graph…',
  );

  try {
    const response = await fetch(url, {
      headers: {
        accept: 'application/json',
      },
      cache: 'no-store',
      credentials: 'same-origin',
    });

    const payload = await response.json();

    ui.showPayload(
      'backendDiagnostics',
      payload,
    );

    ui.log(
      'HTTP backend route diagnostics',
      payload,
    );

    if (!payload?.ok) {
      const missing = Array.isArray(payload?.missingRoutes)
        ? payload.missingRoutes.join(', ')
        : '';

      ui.fail(
        'backendGraph',
        missing
          ? `The active backend is missing: ${missing}`
          : 'The route graph is not attached to the Unified WebSocket runtime.',
      );

      return payload;
    }

    ui.pass(
      'backendGraph',
      'Smoke routes are compiled and attached to the Unified WebSocket runtime.',
    );

    return payload;
  } catch (error) {
    ui.fail(
      'backendGraph',
      error?.message ||
      'Backend route diagnostics could not be loaded.',
    );

    ui.log(
      'backend diagnostics error',
      {
        name: error?.name,
        message: error?.message,
      },
    );

    return null;
  }
}

function readConfig() {
  const node =
    document.getElementById(
      'realtime-smoke-config',
    );

  if (!node) {
    return Object.create(null);
  }

  try {
    return JSON.parse(
      node.textContent ||
      '{}',
    );
  } catch {
    return Object.create(null);
  }
}

function createUi(scope) {
  const byKey = (key) =>
    scope.querySelector(
      `[data-smoke-step="${key}"]`,
    );

  const payloadByKey = (key) =>
    scope.querySelector(
      `[data-smoke-payload="${key}"]`,
    );

  const logNode =
    scope.querySelector(
      '[data-smoke-log]',
    );

  const runButton =
    scope.querySelector(
      '[data-run-smoke]',
    );

  return {
    setEndpoint(url, namespace) {
      setText(
        scope,
        '[data-smoke-endpoint]',
        url,
      );

      setText(
        scope,
        '[data-smoke-namespace]',
        namespace,
      );
    },

    setTransport(state, socketId) {
      setText(
        scope,
        '[data-smoke-transport]',
        state,
      );

      setText(
        scope,
        '[data-smoke-socket-id]',
        socketId || '—',
      );

      if (runButton) {
        runButton.disabled =
          state !== 'open';
      }
    },

    pending(key, message) {
      updateStep(
        byKey(key),
        'pending',
        message,
      );
    },

    pass(key, message) {
      updateStep(
        byKey(key),
        'passed',
        message,
      );
    },

    warn(key, message) {
      updateStep(
        byKey(key),
        'warning',
        message,
      );
    },

    fail(key, message) {
      updateStep(
        byKey(key),
        'failed',
        message,
      );
    },

    showPayload(key, payload) {
      const node =
        payloadByKey(key);

      if (node) {
        node.textContent =
          pretty(payload);
      }
    },

    log(label, payload) {
      if (!logNode) return;

      const item =
        document.createElement('li');

      const heading =
        document.createElement('strong');

      const body =
        document.createElement('pre');

      heading.textContent =
        `${new Date().toLocaleTimeString()} · ${label}`;

      body.textContent =
        pretty(payload);

      item.append(
        heading,
        body,
      );

      logNode.prepend(item);
    },
  };
}

function updateStep(
  node,
  state,
  message,
) {
  if (!node) return;

  node.dataset.state = state;

  const output =
    node.querySelector(
      '[data-step-message]',
    );

  if (output) {
    output.textContent =
      message;
  }
}

function setText(
  scope,
  selector,
  value,
) {
  const node =
    scope.querySelector(selector);

  if (node) {
    node.textContent =
      String(value ?? '');
  }
}

function pretty(value) {
  try {
    return JSON.stringify(
      value,
      null,
      2,
    );
  } catch {
    return String(value ?? '');
  }
}
