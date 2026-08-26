'use strict';

import dgram from 'node:dgram';
import { once } from 'node:events';

export class UdpHarness {
  constructor(handler = null, options = {}) { this.handler = handler; this.options = options; this.server = null; this.address = options.address || null; this.ownsServer = false; }
  async start() {
    if (this.address) return this;
    this.server = dgram.createSocket(this.options.type || 'udp4');
    this.ownsServer = true;
    if (typeof this.handler === 'function') this.server.on('message', this.handler);
    this.server.bind(0, this.options.host || '127.0.0.1');
    await once(this.server, 'listening');
    this.address = this.server.address();
    return this;
  }
  async exchange(payload, options = {}) {
    await this.start();
    const client = dgram.createSocket(this.options.type || 'udp4');
    const response = new Promise((resolve, reject) => {
      const timer = setTimeout(() => { client.close(); reject(new Error('UDP response timed out.')); }, options.timeout || 1000);
      timer.unref?.();
      client.once('message', (message, info) => { clearTimeout(timer); client.close(); resolve({ message, info }); });
      client.once('error', (error) => { clearTimeout(timer); client.close(); reject(error); });
    });
    client.send(payload, options.port || this.address.port, options.host || this.address.address);
    return response;
  }
  async close() { if (this.server && this.ownsServer) { this.server.close(); await once(this.server, 'close').catch(() => {}); } this.server = null; }
}
