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
    payload,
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

    ui.showPayload(
      'acknowledgement',
      acknowledgement,
    );

    ui.pass(
      'browserCommand',
      'Backend acknowledgement received.',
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

socket.connect();

window.rawnodeRealtimeSmoke = {
  socket,
  app,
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
