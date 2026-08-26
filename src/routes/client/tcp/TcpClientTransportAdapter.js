'use strict';

import ClientProtocolRoutePattern from '../core/ClientProtocolRoutePattern.js';
import { clientRouteError } from '../core/errors/ClientProtocolRouteError.js';

export class TcpClientTransportAdapter {
  constructor(client, options = {}) {
    if (!client) throw clientRouteError('TCP client is required.', 'TCP_CLIENT_REQUIRED');
    this.client = client;
    this.options = options;
    this.routes = [];
    this.disposers = [];
    this.connected = false;
  }

  syncRoutes(routes = []) {
    this.routes = [...routes];
    return this;
  }

  attach(handlers) {
    this.detach();
    const exactEvents = new Set();
    let hasDynamic = false;
    for (const route of this.routes) {
      if (route.direction !== 'server-to-client') continue;
      if (route.pattern?.dynamic) hasDynamic = true;
      else if (route.event) exactEvents.add(route.event);
    }

    for (const event of exactEvents) {
      this.disposers.push(subscribe(this.client, event, (...args) => {
        const parsed = parseInbound(args);
        handlers.incoming(event, parsed.payload, {
          transport: 'tcp',
          event,
          reply: parsed.reply,
          raw: parsed.raw,
        });
      }));
    }

    if (hasDynamic) {
      if (typeof this.client.onAny === 'function') {
        const listener = (event, ...args) => {
          if (exactEvents.has(event)) return;
          const parsed = parseInbound(args);
          handlers.incoming(event, parsed.payload, {
            transport: 'tcp',
            event,
            reply: parsed.reply,
            raw: parsed.raw,
          });
        };
        this.client.onAny(listener);
        this.disposers.push(() => this.client.offAny?.(listener));
      } else {
        const listener = (event, payload, reply, meta) => {
          handlers.incoming(event, payload, { transport: 'tcp', event, reply, raw: meta });
        };
        this.disposers.push(subscribe(this.client, 'event', listener));
      }
    }

    const markConnected = (payload) => {
      if (this.connected) return;
      this.connected = true;
      handlers.lifecycle('connected', payload, { transport: 'tcp' });
    };
    const markDisconnected = (payload) => {
      if (!this.connected && this.options.emitInitialDisconnect !== true) return;
      this.connected = false;
      handlers.lifecycle('disconnected', payload, { transport: 'tcp' });
    };
    this.disposers.push(subscribe(this.client, 'connect', markConnected));
    this.disposers.push(subscribe(this.client, 'connected', markConnected));
    this.disposers.push(subscribe(this.client, 'ready', markConnected));
    this.disposers.push(subscribe(this.client, 'disconnect', markDisconnected));
    this.disposers.push(subscribe(this.client, 'disconnected', markDisconnected));
    this.disposers.push(subscribe(this.client, 'close', markDisconnected));
    this.disposers.push(subscribe(this.client, 'error', (error) => handlers.error(error, { transport: 'tcp' })));

    if (this.client.connected === true || this.client.isConnected?.() === true) {
      queueMicrotask(() => markConnected({ recovered: false, existing: true }));
    }
    return () => this.detach();
  }

  async execute(route, payload, params = {}, options = {}) {
    if (route.kind === 'rpc') return await this.executeRpc(route, payload, params, options);
    return await this.executeEvent(route, payload, params, options);
  }

  async executeRpc(route, payload, params, options) {
    const path = route.pattern.interpolate(params);
    const method = String(route.method || 'CALL').toUpperCase();
    const body = payload?.body !== undefined ? payload.body : (payload?.data !== undefined ? payload.data : payload);
    const requestOptions = { ...options, params, path, method };

    if (typeof this.client.call === 'function') return await this.client.call(method, path, body, requestOptions);
    if (typeof this.client.rpc?.call === 'function') return await this.client.rpc.call(method, path, body, requestOptions);

    const methodName = method.toLowerCase();
    if (typeof this.client[methodName] === 'function') {
      return ['GET', 'HEAD', 'DELETE'].includes(method)
        ? await this.client[methodName](path, requestOptions)
        : await this.client[methodName](path, body, requestOptions);
    }

    throw clientRouteError(
      `TCP client does not support RPC route '${route.nameOrSignature}'.`,
      'TCP_CLIENT_RPC_UNSUPPORTED',
      { protocol: 'tcp', route: route.nameOrSignature },
    );
  }

  async executeEvent(route, payload, params, options) {
    const event = route.pattern.interpolate(params);
    const mode = options.mode || 'request';
    const ackMode = String(route.ackPolicy?.mode || 'none').toLowerCase();
    const timeoutMs = options.timeoutMs || route.timeoutMs || route.ackPolicy?.timeoutMs || 0;
    const mustRequest = mode === 'request' || ackMode === 'required';

    if (!mustRequest || mode === 'notify' || mode === 'send') {
      if (typeof this.client.notify === 'function') return await this.client.notify(event, payload, options);
      if (typeof this.client.send === 'function') return await this.client.send(event, payload, options);
      if (typeof this.client.emit === 'function') return this.client.emit(event, payload);
      throw clientRouteError('TCP client does not expose notify(), send(), or emit().', 'TCP_CLIENT_NOTIFY_UNSUPPORTED');
    }

    if (timeoutMs > 0 && typeof this.client.timeout === 'function') {
      const operator = this.client.timeout(timeoutMs);
      if (typeof operator?.request === 'function') return await operator.request(event, payload, options);
      if (typeof operator?.emitWithAck === 'function') return await operator.emitWithAck(event, payload, options);
    }
    if (typeof this.client.request === 'function') return await this.client.request(event, payload, { ...options, timeoutMs });
    if (typeof this.client.emitWithAck === 'function') return await this.client.emitWithAck(event, payload, { ...options, timeoutMs });

    throw clientRouteError('TCP client does not expose a request/ACK API.', 'TCP_CLIENT_REQUEST_UNSUPPORTED');
  }

  detach() {
    for (const dispose of this.disposers.splice(0)) {
      try { dispose?.(); } catch {}
    }
    return true;
  }
}

function subscribe(target, event, listener) {
  if (!target || typeof target.on !== 'function') return () => {};
  target.on(event, listener);
  return () => {
    try {
      if (typeof target.off === 'function') target.off(event, listener);
      else if (typeof target.removeListener === 'function') target.removeListener(event, listener);
    } catch {}
  };
}

function parseInbound(args) {
  const values = [...args];
  const reply = typeof values.at(-1) === 'function' ? values.pop() : null;
  const payload = values.length <= 1 ? values[0] : values[0];
  return { payload, reply, raw: values.slice(1) };
}

export default TcpClientTransportAdapter;
