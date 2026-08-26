'use strict';

import ClientProtocolRouter from '../core/ClientProtocolRouter.js';
import ClientTcpRouteOperator from './ClientTcpRouteOperator.js';
import TcpClientTransportAdapter from './TcpClientTransportAdapter.js';

export class ClientTcpRouter extends ClientProtocolRouter {
  constructor(options = {}) {
    const adapter = options.adapter || new TcpClientTransportAdapter(options.client, options.transportOptions);
    super({ ...options, protocol: 'tcp', adapter });
    this.groupStack = [];
  }

  group(options = {}, callback) {
    this.groupStack.push(normalizeGroup(options));
    try { callback?.(this); } finally { this.groupStack.pop(); }
    return this;
  }

  connection(handler) { return this.lifecycle('connected', handler); }
  disconnect(handler) { return this.lifecycle('disconnected', handler); }
  error(handler) { return this.lifecycle('error', handler); }

  lifecycle(name, handler) {
    return this.defineWithGroup({ direction: 'lifecycle', kind: 'lifecycle', lifecycle: name, handler });
  }

  event(event, handler) {
    return this.defineWithGroup({ direction: 'server-to-client', kind: 'event', event, handler });
  }

  command(event, options = {}) {
    return this.defineWithGroup({ direction: 'client-to-server', kind: 'event', event, ...options });
  }

  rpc(method, path, options = {}) {
    return this.defineWithGroup({ direction: 'client-to-server', kind: 'rpc', method, path: this.applyPath(path), ...options });
  }

  get(path, options = {}) { return this.rpc('GET', path, options); }
  post(path, options = {}) { return this.rpc('POST', path, options); }
  put(path, options = {}) { return this.rpc('PUT', path, options); }
  patch(path, options = {}) { return this.rpc('PATCH', path, options); }
  delete(path, options = {}) { return this.rpc('DELETE', path, options); }

  defineWithGroup(definition) {
    const group = this.currentGroup();
    const route = this.define({
      ...definition,
      name: definition.name ? `${group.name}${definition.name}` : undefined,
      middleware: [...group.middleware, ...(definition.middleware || [])],
      metadata: { ...group.metadata, ...(definition.metadata || {}) },
      tags: [...group.tags, ...(definition.tags || [])],
    });
    if (!route.routeName && definition.name) route.name(`${group.name}${definition.name}`);
    return route;
  }

  applyPath(path) {
    const prefix = this.currentGroup().prefix;
    const normalized = String(path || '/');
    return `${prefix}${normalized}`.replace(/\/+/gu, '/').replace(/\/$/u, '') || '/';
  }

  currentGroup() {
    return this.groupStack.reduce((result, group) => ({
      prefix: `${result.prefix}${group.prefix}`,
      name: `${result.name}${group.name}`,
      middleware: [...result.middleware, ...group.middleware],
      metadata: { ...result.metadata, ...group.metadata },
      tags: [...result.tags, ...group.tags],
    }), { prefix: '', name: '', middleware: [], metadata: {}, tags: [] });
  }

  createOperator(route, params) { return new ClientTcpRouteOperator(this, route, params); }
}

function normalizeGroup(options) {
  if (typeof options === 'string') return { prefix: options, name: '', middleware: [], metadata: {}, tags: [] };
  return {
    prefix: String(options.prefix || ''),
    name: String(options.name || ''),
    middleware: Array.isArray(options.middleware) ? options.middleware : (options.middleware ? [options.middleware] : []),
    metadata: { ...(options.metadata || options.meta || {}) },
    tags: Array.isArray(options.tags) ? options.tags : (options.tags ? [options.tags] : []),
  };
}

export default ClientTcpRouter;
