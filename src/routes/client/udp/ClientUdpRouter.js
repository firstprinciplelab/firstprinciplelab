'use strict';

import ClientProtocolRouter from '../core/ClientProtocolRouter.js';
import ClientUdpRouteOperator from './ClientUdpRouteOperator.js';
import UdpClientTransportAdapter from './UdpClientTransportAdapter.js';

export class ClientUdpRouter extends ClientProtocolRouter {
  constructor(options = {}) {
    const adapter = options.adapter || new UdpClientTransportAdapter(options.client, options.transportOptions);
    super({ ...options, protocol: 'udp', adapter });
    this.groupStack = [];
  }

  group(options = {}, callback) {
    this.groupStack.push(normalizeGroup(options));
    try { callback?.(this); } finally { this.groupStack.pop(); }
    return this;
  }

  connected(handler) { return this.lifecycle('connected', handler); }
  validated(handler) { return this.lifecycle('validated', handler); }
  disconnected(handler) { return this.lifecycle('disconnected', handler); }
  expired(handler) { return this.lifecycle('expired', handler); }
  error(handler) { return this.lifecycle('error', handler); }

  lifecycle(name, handler) {
    return this.defineWithGroup({ direction: 'lifecycle', kind: 'lifecycle', lifecycle: name, handler });
  }

  message(path, handler) {
    return this.defineWithGroup({ direction: 'server-to-client', kind: 'datagram', path: this.applyPath(path), handler });
  }

  datagram(path, options = {}) {
    return this.defineWithGroup({ direction: 'client-to-server', kind: 'datagram', path: this.applyPath(path), ...options });
  }

  command(path, options = {}) { return this.datagram(path, options); }

  defineWithGroup(definition) {
    const group = this.currentGroup();
    const route = this.define({
      ...definition,
      name: definition.name ? `${group.name}${definition.name}` : undefined,
      middleware: [...group.middleware, ...(definition.middleware || [])],
      metadata: { ...group.metadata, ...(definition.metadata || {}) },
      tags: [...group.tags, ...(definition.tags || [])],
    });
    return route;
  }

  applyPath(path) {
    const prefix = this.currentGroup().prefix;
    const normalized = String(path || '');
    if (!prefix) return normalized;
    if (!normalized) return prefix;
    if (prefix.endsWith('.') || normalized.startsWith('.')) return `${prefix}${normalized}`;
    return `${prefix}.${normalized}`;
  }

  currentGroup() {
    return this.groupStack.reduce((result, group) => ({
      prefix: joinPrefix(result.prefix, group.prefix),
      name: `${result.name}${group.name}`,
      middleware: [...result.middleware, ...group.middleware],
      metadata: { ...result.metadata, ...group.metadata },
      tags: [...result.tags, ...group.tags],
    }), { prefix: '', name: '', middleware: [], metadata: {}, tags: [] });
  }

  createOperator(route, params) { return new ClientUdpRouteOperator(this, route, params); }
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

function joinPrefix(left, right) {
  if (!left) return right;
  if (!right) return left;
  if (left.endsWith('.') || right.startsWith('.')) return `${left}${right}`;
  return `${left}.${right}`;
}

export default ClientUdpRouter;
