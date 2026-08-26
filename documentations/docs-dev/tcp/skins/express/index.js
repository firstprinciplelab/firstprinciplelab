'use strict';

// src/tcp/skins/express/index.js
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import { frameMessage, FRAME_TYPE } from '../../utils/Framer.js';
import { FrameParser } from '../../utils/FrameParser.js';
import { WriteQueue } from '../../utils/WriteQueue.js';
import RadixRouter from './Router.js';

class Request {
  constructor(socket, data, params) {
    this.socket = socket;
    this.body = data.body || {};
    this.path = data.path || '/';
    this.method = (data.method || 'GET').toUpperCase();
    this.headers = data.headers || {};
    this.params = params || {};
    this.id = data.id ?? data.reqId ?? null;
  }
}

class Response {
  constructor(socket, writer, reqId = null) {
    this.socket = socket;
    this.writer = writer;

    this.headersSent = false;
    this.statusCode = 200;

    this.reqId = reqId;
  }

  status(code) {
    this.statusCode = code | 0;
    return this;
  }

  json(data) {
    if (this.headersSent) return;
    this.headersSent = true;

    const payload = this.reqId != null
      ? { id: this.reqId, status: this.statusCode, body: data }
      : { status: this.statusCode, body: data };

    const [h, b] = frameMessage(payload, FRAME_TYPE.JSON);
    this.writer.write(h, b);
  }

  async sendFile(filepath, { chunkSize = 64 * 1024 } = {}) {
    if (this.headersSent) return;
    this.headersSent = true;

    let st;
    try {
      st = await fs.promises.stat(filepath);
    } catch {
      return this.status(404).json({ error: 'Not Found' });
    }

    // Send "file-start" control JSON
    const meta = {
      type: 'file-start',
      name: filepath,
      size: st.size,
      chunkSize
    };
    const head = this.reqId != null ? { id: this.reqId, status: this.statusCode, body: meta } : { status: this.statusCode, body: meta };
    const [h1, b1] = frameMessage(head, FRAME_TYPE.JSON);
    this.writer.write(h1, b1);

    // Stream file as BINARY frames (no Buffer.concat)
    await new Promise((resolve, reject) => {
      const stream = fs.createReadStream(filepath, { highWaterMark: chunkSize });

      stream.on('data', (chunk) => {
        const [h, b] = frameMessage(chunk, FRAME_TYPE.BINARY);
        this.writer.write(h, b);
      });

      stream.on('end', () => resolve());
      stream.on('error', reject);
    });

    // Optional "file-end"
    const end = { type: 'file-end', name: filepath };
    const endPayload = this.reqId != null ? { id: this.reqId, status: this.statusCode, body: end } : { status: this.statusCode, body: end };
    const [h2, b2] = frameMessage(endPayload, FRAME_TYPE.JSON);
    this.writer.write(h2, b2);
  }
}

export default class ExpressSkin extends EventEmitter {
  constructor(options = {}) {
    super();

    this.options = {
      maxFrameSize: options.maxFrameSize ?? 8 * 1024 * 1024,
      maxQueueBytesPerSocket: options.maxQueueBytesPerSocket ?? 16 * 1024 * 1024
    };

    this.router = new RadixRouter();
    this.globalMiddleware = [];

    this._parsers = new WeakMap(); // raw socket -> FrameParser
    this._writers = new WeakMap(); // raw socket -> WriteQueue

    ['get', 'post', 'put', 'delete', 'patch'].forEach((verb) => {
      this[verb] = (path, fn) => this.router.insert(verb.toUpperCase(), path, fn);
    });
  }

  use(fn) {
    this.globalMiddleware.push(fn);
  }

  onConnection(socket) {
    const writer = new WriteQueue(socket, { maxQueueBytes: this.options.maxQueueBytesPerSocket });
    this._writers.set(socket, writer);

    const parser = new FrameParser({
      mode: 'v2',
      maxFrameSize: this.options.maxFrameSize,
      onFrame: (payload, type) => {
        if (type !== FRAME_TYPE.JSON) return;
        this._handlePacket(socket, payload);
      }
    });

    this._parsers.set(socket, parser);
  }

  onDisconnect(socket) {
    this._parsers.delete(socket);
    this._writers.delete(socket);
  }

  onData(socket, chunk) {
    const parser = this._parsers.get(socket);
    if (!parser) return;
    parser.push(chunk);
  }

  _handlePacket(socket, payload) {
    let json;
    try {
      json = JSON.parse(payload.toString('utf-8'));
    } catch (e) {
      return; // drop invalid JSON
    }

    const method = (json.method || 'GET').toUpperCase();
    const path = json.path || '/';

    const match = this.router.lookup(method, path);
    const req = new Request(socket, json, match ? match.params : {});
    const writer = this._writers.get(socket);
    const res = new Response(socket, writer, req.id);

    const stack = [...this.globalMiddleware];
    if (match) stack.push(match.handler);

    this._runStack(req, res, stack, 0);
  }

  _runStack(req, res, stack, index) {
    if (index >= stack.length) {
      if (!res.headersSent) res.status(404).json({ error: 'Not Found' });
      return;
    }

    const fn = stack[index];
    try {
      fn(req, res, () => this._runStack(req, res, stack, index + 1));
    } catch (err) {
      if (!res.headersSent) res.status(500).json({ error: 'Internal Server Error' });
    }
  }
}
