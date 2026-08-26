'use strict';

// src/submodules/tcp/client/index.js
import net from 'node:net';
import { EventEmitter } from 'node:events';
import { frameMessage, FRAME_TYPE } from '../utils/Framer.js';
import { FrameParser } from '../utils/FrameParser.js';
import { WriteQueue } from '../utils/WriteQueue.js';

export default class TcpClient extends EventEmitter {
  constructor(host, port, options = {}) {
    super();
    this.host = host;
    this.port = port;

    this.options = {
      maxFrameSize: options.maxFrameSize ?? 8 * 1024 * 1024,
      ackTimeoutMs: options.ackTimeoutMs ?? 10_000,
      maxQueueBytes: options.maxQueueBytes ?? 16 * 1024 * 1024
    };

    this.socket = new net.Socket();
    this.writer = new WriteQueue(this.socket, { maxQueueBytes: this.options.maxQueueBytes });

    this._ackSeq = 0;
    this._acks = new Map(); // id -> { fn, timer }

    this.parser = new FrameParser({
      mode: 'auto',
      maxFrameSize: this.options.maxFrameSize,
      onFrame: (payload, type) => this._onFrame(payload, type)
    });

    this.socket.on('data', (chunk) => this.parser.push(chunk));
    this.socket.on('connect', () => this.emit('connect'));
    this.socket.on('close', () => this.emit('disconnect'));
    this.socket.on('error', (err) => this.emit('error', err));
  }

  connect() {
    return new Promise((resolve, reject) => {
      const onErr = (e) => { cleanup(); reject(e); };
      const onOk = () => { cleanup(); resolve(); };
      const cleanup = () => {
        try { this.socket.off('error', onErr); } catch {}
        try { this.socket.off('connect', onOk); } catch {}
      };

      this.socket.once('error', onErr);
      this.socket.once('connect', onOk);
      this.socket.connect(this.port, this.host);
    });
  }

  send(event, data, ack) {
    let ackId = null;

    if (typeof ack === 'function') {
      ackId = (++this._ackSeq).toString(36);

      const timer = setTimeout(() => {
        const entry = this._acks.get(ackId);
        if (!entry) return;
        this._acks.delete(ackId);
        try { entry.fn({ error: 'ACK_TIMEOUT' }); } catch {}
      }, this.options.ackTimeoutMs);
      timer.unref?.();

      this._acks.set(ackId, { fn: ack, timer });
    }

    const packet = ackId ? { e: event, d: data, i: ackId } : { e: event, d: data };
    const [h, b] = frameMessage(packet, FRAME_TYPE.JSON);
    this.writer.write(h, b);
  }

  close() {
    try { this.socket.end(); } catch {}
  }

  _onFrame(payload, type) {
    if (type !== FRAME_TYPE.JSON) {
      this.emit('frame', type, payload);
      return;
    }

    let msg;
    try {
      msg = JSON.parse(payload.toString('utf-8'));
    } catch {
      return;
    }

    const event = msg.e || msg.event;
    const data = msg.d ?? msg.data;

    const ackRequestId = msg.i ?? msg.ackId;
    const ackResponseId = msg.a ?? msg.ack;

    if (ackResponseId != null) {
      const key = String(ackResponseId);
      const entry = this._acks.get(key);
      if (!entry) return;

      this._acks.delete(key);
      if (entry.timer) clearTimeout(entry.timer);
      try { entry.fn(data); } catch {}
      return;
    }

    const ackFn = (ackRequestId != null)
      ? (responseData) => {
          const packet = { a: ackRequestId, d: responseData };
          const [h, b] = frameMessage(packet, FRAME_TYPE.JSON);
          this.writer.write(h, b);
        }
      : null;

    if (typeof event === 'string' && event) {
      this.emit(event, data, ackFn);
    }
  }
}
