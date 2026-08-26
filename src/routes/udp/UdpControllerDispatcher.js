'use strict';

import UdpRequest from './UdpRequest.js';
import UdpResponse from './UdpResponse.js';

export class UdpControllerDispatcher {
  constructor(options = {}) { this.compiler = options.compiler; this.app = options.app || null; this.container = options.container || this.app?.container || this.app || null; this.production = options.production === true; }

  compile(route, globalMiddleware = []) {
    return this.compiler.compile(route, {
      globalMiddleware,
      onResult: async (result, context) => {
        if (route.responsePolicy === 'none') { if (!context.response.sent) context.response.noContent(); return; }
        if (result !== undefined && !context.response.sent) context.response.reply(result);
        if (route.responsePolicy === 'required' && !context.response.sent) throw Object.assign(new Error('UDP route requires a response.'), { code: 'UDP_RESPONSE_REQUIRED', expose: true });
      },
    });
  }

  async dispatch(route, body, nativeResponse, nativeRequest, params = null) {
    if (route.maxPayloadBytes > 0 && size(body) > route.maxPayloadBytes) {
      const error = Object.assign(new Error('UDP payload exceeds route limit.'), { code: 'UDP_ROUTE_PAYLOAD_TOO_LARGE', status: 413, expose: true });
      const request = new UdpRequest(nativeRequest, route, { params, app: this.app, container: this.container });
      const response = new UdpResponse(nativeResponse, request, route, { production: this.production });
      response.error(error); throw error;
    }
    const request = new UdpRequest(nativeRequest, route, { params, app: this.app, container: nativeRequest?.container || this.container });
    const response = new UdpResponse(nativeResponse, request, route, { production: this.production });
    try { return await route.dispatch(request, response, { app: this.app, container: request.container, peer: request.peer, signal: request.signal }); }
    catch (error) { response.error(error); throw error; }
  }
}
function size(value) { if (value == null) return 0; if (Buffer.isBuffer(value) || value instanceof Uint8Array) return value.byteLength; if (typeof value === 'string') return Buffer.byteLength(value); try { return Buffer.byteLength(JSON.stringify(value)); } catch { return Number.MAX_SAFE_INTEGER; } }
export default UdpControllerDispatcher;


