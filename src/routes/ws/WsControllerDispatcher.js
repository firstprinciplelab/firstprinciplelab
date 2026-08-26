'use strict';

import WsRequest from './WsRequest.js';
import WsResponse from './WsResponse.js';
import { RouteConfigurationError } from '../core/errors/RouteError.js';

export class WsControllerDispatcher {
  constructor(options = {}) {
    this.compiler = options.compiler;
    this.metrics = options.metrics || null;
    this.app = options.app || null;
    this.container = options.container || this.app?.container || this.app || null;
    this.production = options.production === true;
    this.sequence = 0;
  }

  compile(route, globalMiddleware = []) {
    return this.compiler.compile(route, {
      globalMiddleware,
      onResult: async (result, context) => {
        if (route.kind !== 'event') return;
        if (route.ackPolicy.mode === 'none') return;
        if (result !== undefined && !context.response.acknowledged && context.response.acknowledge) context.response.ack(result);
        if (route.ackPolicy.mode === 'required' && !context.response.acknowledged) {
          throw new RouteConfigurationError(`WebSocket route '${route.nameOrSignature}' requires an acknowledgement.`, { protocol: 'ws', route: route.nameOrSignature });
        }
      },
    });
  }

  async dispatch(route, native = {}) {
    const payloadBytes = estimateBytes(native.payload);
    if (route.payloadLimitBytes > 0 && payloadBytes > route.payloadLimitBytes) {
      const error = Object.assign(new Error('WebSocket payload exceeds route limit.'), { code: 'WS_ROUTE_PAYLOAD_TOO_LARGE', status: 413, expose: true });
      const response = new WsResponse({ socket: native.socket, namespace: native.namespace, ack: native.ack, route, production: this.production, metrics: this.metrics });
      response.error(error);
      return false;
    }
    const request = new WsRequest({ ...native, id: native.id || `${native.socket?.id || 'ws'}:${++this.sequence}`, route, app: this.app, container: native.container || this.container });
    const response = new WsResponse({ socket: native.socket, namespace: native.namespace, ack: native.ack, route, production: this.production, metrics: this.metrics });
    try {
      return await route.dispatch(request, response, { ...native, app: this.app, container: request.container, socket: native.socket });
    } catch (error) {
      response.error(error);
      throw error;
    }
  }
}

function estimateBytes(value) { if (value == null) return 0; if (Buffer.isBuffer(value) || value instanceof Uint8Array) return value.byteLength; if (typeof value === 'string') return Buffer.byteLength(value); try { return Buffer.byteLength(JSON.stringify(value)); } catch { return Number.MAX_SAFE_INTEGER; } }
export default WsControllerDispatcher;


