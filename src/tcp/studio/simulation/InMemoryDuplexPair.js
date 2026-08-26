'use strict';

import { Duplex } from 'node:stream';

class MemorySide extends Duplex {
  constructor(name, options = {}) {
    super({
      readableObjectMode: false,
      writableObjectMode: false,
      highWaterMark: options.highWaterMark || 16 * 1024,
    });

    this.name = name;
    this.peer = null;
    this._memoryClosed = false;
  }

  _read() {}

  _write(chunk, encoding, callback) {
    if (this._memoryClosed) {
      callback(new Error(`${this.name} is closed.`));
      return;
    }

    const data = Buffer.isBuffer(chunk)
      ? Buffer.from(chunk)
      : Buffer.from(chunk, encoding);

    queueMicrotask(() => {
      if (!this.peer?._memoryClosed && !this.peer?.destroyed) {
        this.peer.push(data);
      }
    });

    callback();
  }

  _final(callback) {
    this._memoryClosed = true;
    if (!this.peer?._memoryClosed && !this.peer?.destroyed) {
      this.peer.push(null);
    }
    callback();
  }

  _destroy(error, callback) {
    this._memoryClosed = true;
    if (!this.peer?._memoryClosed && !this.peer?.destroyed) {
      this.peer.push(null);
    }
    callback(error);
  }
}

export function createInMemoryDuplexPair(options = {}) {
  const client = new MemorySide('client', options);
  const server = new MemorySide('server', options);
  client.peer = server;
  server.peer = client;

  return {
    client,
    server,
    close() {
      client.destroy();
      server.destroy();
    },
  };
}

export { MemorySide };
export default createInMemoryDuplexPair;
