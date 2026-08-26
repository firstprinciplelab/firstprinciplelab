'use strict';

import { ProtocolResponseAlreadySentError } from '../core/errors/RouteError.js';

export class TcpRpcResponse {
  constructor(native, route) { this.native = native; this.route = route; }
  get sent() { return this.native?.headersSent === true; }
  get headersSent() { return this.sent; }
  get statusCode() { return this.native?.statusCode || 200; }
  status(code) { this._open(); this.native.status(code); return this; }
  header(name, value) { this._open(); this.native.header(name, value); return this; }
  json(data) { this._open(); return this.native.json(data); }
  async jsonAsync(data) { this._open(); return this.native.jsonAsync ? await this.native.jsonAsync(data) : this.native.json(data); }
  send(data) { this._open(); return this.native.send(data); }
  binary(data, meta = null) { this._open(); return this.native.binary(data, meta); }
  stream(readable, options = {}) { this._open(); return this.native.stream(readable, options); }
  sendFile(file, options = {}) { this._open(); return this.native.sendFile(file, options); }
  noContent() { this.status(204); return this.json(null); }
  error(error, status = null) { if (this.sent) return false; this.status(status || error?.status || 500); return this.json({ ok: false, error: { code: error?.code || 'TCP_RPC_ERROR', message: error?.expose ? error.message : 'Internal Server Error' } }); }
  _open() { if (this.sent) throw new ProtocolResponseAlreadySentError('TCP RPC response already sent.', { protocol: 'tcp', route: this.route?.nameOrSignature }); }
}
export default TcpRpcResponse;


