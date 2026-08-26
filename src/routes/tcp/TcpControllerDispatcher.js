'use strict';

import TcpRpcRequest from './TcpRpcRequest.js';
import TcpRpcResponse from './TcpRpcResponse.js';
import TcpEventRequest from './TcpEventRequest.js';
import TcpEventResponse from './TcpEventResponse.js';

export class TcpControllerDispatcher {
  constructor(options = {}) { this.compiler = options.compiler; this.metrics = options.metrics || null; this.app = options.app || null; this.container = options.container || this.app?.container || this.app || null; this.production = options.production === true; this.sequence = 0; }

  compile(route, globalMiddleware = []) {
    return this.compiler.compile(route, {
      globalMiddleware,
      onResult: async (result, context) => {
        if (route.kind === 'rpc') {
          if (result !== undefined && !context.response.sent) await context.response.jsonAsync(result);
          else if (result === undefined && !context.response.sent) context.response.noContent();
          return;
        }
        if (route.ackPolicy.mode !== 'none' && result !== undefined && !context.response.acknowledged && context.response.acknowledge) context.response.ack(result);
        if (route.ackPolicy.mode === 'required' && !context.response.acknowledged) throw Object.assign(new Error('TCP event route requires an acknowledgement.'), { code: 'TCP_ACK_REQUIRED', expose: true });
      },
    });
  }

  async dispatchRpc(route, nativeRequest, nativeResponse) {
    const request = new TcpRpcRequest(nativeRequest, route, { app: this.app, container: this.container });
    const response = new TcpRpcResponse(nativeResponse, route);
    try { return await route.dispatch(request, response, { app: this.app, container: request.container, socket: request.socket, signal: request.signal }); }
    catch (error) { response.error(error); throw error; }
  }

  async dispatchEvent(route, socket, payload, ack, nativeContext = {}) {
    if (route.payloadLimitBytes > 0 && estimateBytes(payload) > route.payloadLimitBytes) {
      const error = Object.assign(new Error('TCP event payload exceeds route limit.'), { code: 'TCP_ROUTE_PAYLOAD_TOO_LARGE', status: 413, expose: true });
      const response = new TcpEventResponse({ socket, ack, route, runtime: nativeContext.runtime, production: this.production, metrics: this.metrics });
      response.error(error); throw error;
    }
    const request = new TcpEventRequest({ socket, payload, event: route.eventValue, route, context: nativeContext.connection || nativeContext, app: this.app, container: nativeContext.container || this.container, sequence: ++this.sequence });
    const response = new TcpEventResponse({ socket, ack, route, runtime: nativeContext.runtime, production: this.production, metrics: this.metrics });
    try { return await route.dispatch(request, response, { ...nativeContext, app: this.app, container: request.container, socket, signal: request.signal }); }
    catch (error) { response.error(error); throw error; }
  }
}
function estimateBytes(value) { if (value == null) return 0; if (Buffer.isBuffer(value) || value instanceof Uint8Array) return value.byteLength; if (typeof value === 'string') return Buffer.byteLength(value); try { return Buffer.byteLength(JSON.stringify(value)); } catch { return Number.MAX_SAFE_INTEGER; } }
export default TcpControllerDispatcher;


