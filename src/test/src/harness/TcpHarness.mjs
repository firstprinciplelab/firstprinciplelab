'use strict';

import net from 'node:net';
import { once } from 'node:events';

export class TcpHarness {
  constructor(target = null, options = {}) { this.target = target; this.options = options; this.server = null; this.ownsServer = false; this.address = options.address || null; }
  async start() {
    if (this.address) return this;
    if (this.target?.listening) this.server = this.target;
    else {
      if (typeof this.target !== 'function') throw new TypeError('TcpHarness requires a connection handler, server, or address.');
      this.server = net.createServer(this.target);
      this.ownsServer = true;
      this.server.listen(0, this.options.host || '127.0.0.1');
      await once(this.server, 'listening');
    }
    this.address = this.server.address();
    return this;
  }
  async exchange(payload, options = {}) {
    await this.start();
    const address = this.address;
    return new Promise((resolve, reject) => {
      const socket = net.createConnection({ host: options.host || address.address, port: options.port || address.port });
      const chunks = [];
      const timer = setTimeout(() => { socket.destroy(); resolve(Buffer.concat(chunks)); }, options.timeout || 250);
      timer.unref?.();
      socket.on('data', (chunk) => { chunks.push(chunk); if (options.until && options.until(Buffer.concat(chunks))) { clearTimeout(timer); socket.end(); resolve(Buffer.concat(chunks)); } });
      socket.once('error', (error) => { clearTimeout(timer); reject(error); });
      socket.once('end', () => { clearTimeout(timer); resolve(Buffer.concat(chunks)); });
      socket.once('connect', () => socket.end(payload));
    });
  }
  async close() { if (this.ownsServer && this.server) await new Promise((resolve) => this.server.close(resolve)); this.server = null; }
}
