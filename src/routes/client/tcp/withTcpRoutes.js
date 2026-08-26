'use strict';

import ClientTcpRouter from './ClientTcpRouter.js';
import { clientRouteError } from '../core/errors/ClientProtocolRouteError.js';

const ROUTER = Symbol.for('rawnode.client.tcp.router');

export function withTcpRoutes(client, defaults = {}) {
  if (!client || (typeof client !== 'object' && typeof client !== 'function')) {
    throw clientRouteError('A TCP client instance is required.', 'TCP_CLIENT_REQUIRED');
  }
  if (client[ROUTER]) return client;

  Object.defineProperties(client, {
    [ROUTER]: { value: null, writable: true, configurable: true },
    useRoutes: {
      configurable: true,
      value(definition, options = {}) {
        if (!this[ROUTER]) {
          this[ROUTER] = new ClientTcpRouter({ client: this, ...defaults, ...options });
        }
        this[ROUTER].mount(definition, options);
        return this;
      },
    },
    unuseRoutes: {
      configurable: true,
      value() { this[ROUTER]?.close(); this[ROUTER] = null; return this; },
    },
    route: {
      configurable: true,
      value(name, params = {}) {
        if (!this[ROUTER]) throw clientRouteError('TCP client routes are not mounted.', 'TCP_CLIENT_ROUTES_NOT_MOUNTED');
        return this[ROUTER].route(name, params);
      },
    },
    hasRoute: { configurable: true, value(name) { return this[ROUTER]?.has(name) === true; } },
    routeList: { configurable: true, value(options = {}) { return this[ROUTER]?.list(options) || []; } },
    routeHealth: { configurable: true, value() { return this[ROUTER]?.health() || null; } },
    routeSnapshot: { configurable: true, value() { return this[ROUTER]?.snapshot() || null; } },
  });
  return client;
}

export function getTcpClientRouter(client) { return client?.[ROUTER] || null; }
export default withTcpRoutes;
