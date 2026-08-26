'use strict';

import { ProtocolRouteNotAttachedError } from '../core/errors/RouteError.js';

export class TcpCompositeBridge {
  constructor(runtime) {
    this.runtime = runtime;
    this.rpc = findRpc(runtime);
    this.events = findEvents(runtime);
    this.connections = runtime?.connections || runtime?.server || null;
  }
  assert(required = {}) {
    if (required.rpc && !this.rpc) throw new ProtocolRouteNotAttachedError('TCP RPC routes require the existing ExpressSkin/radix router runtime.', { protocol: 'tcp' });
    if (required.events && !this.events) throw new ProtocolRouteNotAttachedError('TCP event routes require the existing SocketSkin runtime.', { protocol: 'tcp' });
    return this;
  }
  snapshot() { return { rpc: !!this.rpc, events: !!this.events, connections: !!this.connections }; }
}
function findRpc(runtime) { if (!runtime) return null; for (const candidate of [runtime.rpc, runtime.express, runtime.routerApp, runtime]) if (candidate && typeof candidate.route === 'function' && (typeof candidate.get === 'function' || candidate.router)) return candidate; return null; }
function findEvents(runtime) { if (!runtime) return null; for (const candidate of [runtime.events, runtime.socket, runtime.io, runtime]) if (candidate && typeof candidate.handle === 'function') return candidate; return null; }
export default TcpCompositeBridge;


