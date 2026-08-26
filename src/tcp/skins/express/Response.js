'use strict';

import fs from 'node:fs';
import path from 'node:path';
import { frameMessage, FRAME_TYPE } from '../../utils/Framer.js';

export class Response {
  constructor(socket, writer, reqId = null, options = {}) {
    this.socket = socket; this.writer = writer; this.reqId = reqId; this.headersSent = false; this.statusCode = 200; this.headers = Object.create(null); this.signal = options.signal || null; this.metrics = options.metrics || null; this.trackBytes = options.trackBytes || null; this.exposeFilePath = options.exposeFilePath === true;
  }
  status(code) { this.statusCode = Math.max(100, Math.min(599, Number(code) || 200)); return this; }
  header(name, value) { if (!this.headersSent) this.headers[String(name).toLowerCase()] = value; return this; }
  _envelope(body) { const value = { status: this.statusCode, body }; if (this.reqId != null) value.id = this.reqId; if (Object.keys(this.headers).length) value.headers = { ...this.headers }; return value; }
  _frame(body, type = FRAME_TYPE.JSON) { return frameMessage(body, type); }
  _track(header, body) { const bytes = header.length + body.length; this.trackBytes?.(bytes); this.metrics?.inc?.('bytes_out_total', bytes); }
  json(data) { if (this.headersSent) return false; this.headersSent = true; const [header, body] = this._frame(this._envelope(data)); this._track(header, body); return this.writer.write(header, body); }
  async jsonAsync(data) { if (this.headersSent) return false; this.headersSent = true; const [header, body] = this._frame(this._envelope(data)); this._track(header, body); await this.writer.writeAsync(header, body, { signal: this.signal }); return true; }
  send(data) { if (Buffer.isBuffer(data) || data instanceof Uint8Array) return this.binary(data); if (typeof data === 'string') return this.json(data); return this.json(data); }
  binary(data, meta = null) { if (this.headersSent) return false; this.headersSent = true; if (meta) { const [mh, mb] = this._frame(this._envelope(meta)); this._track(mh, mb); this.writer.write(mh, mb); } const [header, body] = this._frame(Buffer.from(data), FRAME_TYPE.BINARY); this._track(header, body); return this.writer.write(header, body); }
  async stream(readable, options = {}) {
    if (this.headersSent) return false; this.headersSent = true;
    const start = this._envelope({ type: 'stream-start', name: options.name || null, contentType: options.contentType || null, size: options.size ?? null });
    let [header, body] = this._frame(start); this._track(header, body); await this.writer.writeAsync(header, body, { signal: this.signal });
    try {
      for await (const chunk of readable) { if (this.signal?.aborted) throw this.signal.reason || new Error('ABORTED'); [header, body] = this._frame(Buffer.from(chunk), FRAME_TYPE.STREAM); this._track(header, body); await this.writer.writeAsync(header, body, { signal: this.signal }); }
      [header, body] = this._frame(this._envelope({ type: 'stream-end', name: options.name || null })); this._track(header, body); await this.writer.writeAsync(header, body, { signal: this.signal }); return true;
    } catch (error) { try { readable.destroy?.(error); } catch {} throw error; }
  }
  async sendFile(filepath, options = {}) {
    if (this.headersSent) return false;
    let stat;
    try { stat = await fs.promises.stat(filepath); }
    catch { this.status(404); await this.jsonAsync({ error: 'Not Found' }); return false; }
    if (!stat.isFile()) { this.status(404); await this.jsonAsync({ error: 'Not Found' }); return false; }
    const chunkSize = Math.max(1024, Number(options.chunkSize) || 64 * 1024);
    const name = options.name || (this.exposeFilePath ? String(filepath) : path.basename(filepath));
    const stream = fs.createReadStream(filepath, { highWaterMark: chunkSize, signal: this.signal || undefined });
    return this.stream(stream, { name, size: stat.size, contentType: options.contentType });
  }
}
export default Response;
