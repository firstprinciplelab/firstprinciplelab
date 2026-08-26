'use strict';

import { clientRouteError } from '../core/errors/ClientProtocolRouteError.js';

export class UdpClientTransportAdapter {
  constructor(client, options = {}) {
    if (!client) throw clientRouteError('UDP client is required.', 'UDP_CLIENT_REQUIRED');
    this.client = client;
    this.options = options;
    this.routes = [];
    this.disposers = [];
    this.connected = false;
  }

  syncRoutes(routes = []) { this.routes = [...routes]; return this; }

  attach(handlers) {
    this.detach();

    const messageListener = (...args) => {
      const parsed = parseDatagram(args);
      if (!parsed.path) return;
      handlers.incoming(parsed.path, parsed.payload, {
        transport: 'udp',
        path: parsed.path,
        peer: parsed.peer,
        correlationId: parsed.correlationId,
        reliable: parsed.reliable,
        reply: parsed.reply,
        raw: parsed.raw,
      });
    };
    this.disposers.push(subscribe(this.client, 'message', messageListener));
    this.disposers.push(subscribe(this.client, 'datagram', messageListener));

    const markConnected = (payload) => {
      if (this.connected) return;
      this.connected = true;
      handlers.lifecycle('connected', payload, { transport: 'udp' });
    };
    const markValidated = (payload) => handlers.lifecycle('validated', payload, { transport: 'udp' });
    const markDisconnected = (payload) => {
      if (!this.connected && this.options.emitInitialDisconnect !== true) return;
      this.connected = false;
      handlers.lifecycle('disconnected', payload, { transport: 'udp' });
    };

    this.disposers.push(subscribe(this.client, 'connect', markConnected));
    this.disposers.push(subscribe(this.client, 'connected', markConnected));
    this.disposers.push(subscribe(this.client, 'ready', markConnected));
    this.disposers.push(subscribe(this.client, 'validated', markValidated));
    this.disposers.push(subscribe(this.client, 'peer:validated', markValidated));
    this.disposers.push(subscribe(this.client, 'disconnect', markDisconnected));
    this.disposers.push(subscribe(this.client, 'disconnected', markDisconnected));
    this.disposers.push(subscribe(this.client, 'close', markDisconnected));
    this.disposers.push(subscribe(this.client, 'expired', (payload) => handlers.lifecycle('expired', payload, { transport: 'udp' })));
    this.disposers.push(subscribe(this.client, 'error', (error) => handlers.error(error, { transport: 'udp' })));

    if (this.client.connected === true || this.client.isConnected?.() === true) {
      queueMicrotask(() => markConnected({ existing: true }));
    }
    return () => this.detach();
  }

  async execute(route, payload, params = {}, options = {}) {
    const path = route.pattern.interpolate(params);
    const responseMode = String(route.responseMode || route.manifest?.response || 'optional').toLowerCase();
    const mode = options.mode || (responseMode === 'none' ? 'send' : 'request');
    const reliabilityMode = String(route.reliabilityMode || route.manifest?.reliability || 'inherit').toLowerCase();
    const reliable = options.reliable ?? (reliabilityMode === 'reliable' ? true : reliabilityMode === 'unreliable' ? false : undefined);
    const data = payload?.data !== undefined ? payload.data : payload;
    const operationOptions = {
      ...options,
      correlation: route.correlationMode,
      replay: route.replayMode,
      idempotency: route.idempotency,
      route: route.nameOrSignature,
    };

    if (mode === 'request') {
      if (responseMode === 'none' || responseMode === 'forbidden') {
        throw clientRouteError(
          `UDP route '${route.nameOrSignature}' does not permit a response.`,
          'UDP_CLIENT_RESPONSE_FORBIDDEN',
          { protocol: 'udp', route: route.nameOrSignature },
        );
      }
      if (typeof this.client.request !== 'function') {
        throw clientRouteError('UDP client does not expose request().', 'UDP_CLIENT_REQUEST_UNSUPPORTED');
      }
      return await this.client.request(path, data, reliable, operationOptions);
    }

    if (responseMode === 'required' && options.allowMissingResponse !== true) {
      throw clientRouteError(
        `UDP route '${route.nameOrSignature}' requires request() and a correlated response.`,
        'UDP_CLIENT_RESPONSE_REQUIRED',
        { protocol: 'udp', route: route.nameOrSignature },
      );
    }
    if (typeof this.client.send !== 'function') {
      throw clientRouteError('UDP client does not expose send().', 'UDP_CLIENT_SEND_UNSUPPORTED');
    }
    return await this.client.send(path, data, reliable, operationOptions);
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

function parseDatagram(args) {
  const values = [...args];
  if (values.length === 1 && values[0] && typeof values[0] === 'object') {
    const packet = values[0];
    return {
      path: packet.path || packet.event || packet.name || packet.route || null,
      payload: packet.data ?? packet.payload ?? packet.body,
      peer: packet.peer || packet.remote || null,
      correlationId: packet.correlationId || packet.correlation_id || packet.id || null,
      reliable: packet.reliable,
      reply: typeof packet.reply === 'function' ? packet.reply : null,
      raw: packet,
    };
  }
  const [path, payload, third, fourth] = values;
  const reply = typeof third === 'function' ? third : (typeof fourth === 'function' ? fourth : null);
  const meta = (third && typeof third === 'object' && typeof third !== 'function') ? third : (fourth && typeof fourth === 'object' ? fourth : {});
  return {
    path: path == null ? null : String(path),
    payload,
    peer: meta?.peer || meta?.remote || null,
    correlationId: meta?.correlationId || meta?.correlation_id || null,
    reliable: meta?.reliable,
    reply,
    raw: meta,
  };
}

export default UdpClientTransportAdapter;
