'use strict';

// app/Providers/WebSocketHandshakeServiceProvider.js

import { timingSafeEqual } from 'node:crypto';

function secureEqual(left, right) {
  const actual = Buffer.from(String(left ?? ''), 'utf8');
  const expected = Buffer.from(String(right ?? ''), 'utf8');

  if (actual.length !== expected.length) {
    return false;
  }

  return timingSafeEqual(actual, expected);
}

function normalizeUserId(value, fallback) {
  const userId = String(value || fallback || '')
    .trim()
    .slice(0, 128);

  return userId || String(fallback || '');
}

export default class WebSocketHandshakeServiceProvider {
  static dependencies = ['app'];

  /*
   * The WebSocket runtime must exist before this provider installs connection
   * middleware.
   */
  static after = Object.freeze([
    'WebSocketServiceProvider',
  ]);

  /*
   * Authentication must be installed before routes attach and before Unified
   * accepts upgrades.
   */
  static before = Object.freeze([
    'RouteServerServiceProvider',
    'UnifiedServerServiceProvider',
  ]);

  static priority = 80;

  constructor(app) {
    this.app = app;
    this.installed = false;
  }

  boot() {
    if (this.installed) {
      return;
    }

    const ws = this.app.resolve('ws');

    if (!ws || typeof ws.use !== 'function') {
      throw Object.assign(
        new Error(
          'The RawNode WebSocket runtime is unavailable.',
        ),
        {
          code: 'WS_RUNTIME_UNAVAILABLE',
        },
      );
    }

    const production =
      String(
        process.env.APP_ENV ||
        process.env.NODE_ENV ||
        '',
      ).toLowerCase() === 'production';

    /*
     * Local example fallback only.
     *
     * Production must provide a short-lived connection credential rather than
     * relying on this demonstration token.
     */
    const expectedToken =
      process.env.WS_DEMO_TOKEN ||
      (production ? null : 'dev-token');

    if (!expectedToken) {
      throw Object.assign(
        new Error(
          'WS_DEMO_TOKEN is required in production.',
        ),
        {
          code: 'WS_DEMO_TOKEN_REQUIRED',
        },
      );
    }

    ws.use(async (socket) => {
      const token =
        socket.handshake?.query?.token;

      if (!secureEqual(token, expectedToken)) {
        throw Object.assign(
          new Error(
            'Unauthorized WebSocket connection',
          ),
          {
            code: 'WS_UNAUTHORIZED',
            status: 401,
            expose: true,
          },
        );
      }

      if (
        !socket.data ||
        typeof socket.data !== 'object'
      ) {
        socket.data = Object.create(null);
      }

      const userId = normalizeUserId(
        socket.handshake?.query?.userId,
        socket.id,
      );

      const principal = Object.freeze({
        id: userId,
      });

      socket.data.userId = userId;
      socket.data.user = principal;
      socket.data.principal = principal;
      socket.data.authenticated = true;
      socket.data.authenticatedAt = Date.now();
    });

    this.installed = true;
  }
}