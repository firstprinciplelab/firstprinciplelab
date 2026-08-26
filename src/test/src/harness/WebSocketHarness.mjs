'use strict';

export class WebSocketHarness {
  constructor(url, options = {}) { this.url = url; this.options = options; this.socket = null; this.messages = []; this.waiters = []; }
  async connect() {
    if (this.socket) return this;
    const WebSocketClass = this.options.WebSocket || globalThis.WebSocket;
    if (typeof WebSocketClass !== 'function') throw new Error('WebSocketHarness requires a WebSocket implementation (available natively in modern Node.js).');
    this.socket = new WebSocketClass(this.url, this.options.protocols);
    await new Promise((resolve, reject) => {
      this.socket.addEventListener('open', resolve, { once: true });
      this.socket.addEventListener('error', reject, { once: true });
    });
    this.socket.addEventListener('message', (event) => {
      const value = event.data;
      if (this.waiters.length) this.waiters.shift().resolve(value);
      else this.messages.push(value);
    });
    return this;
  }
  async send(value) { await this.connect(); this.socket.send(typeof value === 'string' || value instanceof ArrayBuffer ? value : JSON.stringify(value)); return this; }
  async nextMessage({ timeout = 1000 } = {}) {
    if (this.messages.length) return this.messages.shift();
    let resolve, reject;
    const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
    const record = { resolve, reject };
    this.waiters.push(record);
    const timer = setTimeout(() => { const index = this.waiters.indexOf(record); if (index >= 0) this.waiters.splice(index, 1); reject(new Error('WebSocket message timed out.')); }, timeout);
    timer.unref?.();
    return promise.finally(() => clearTimeout(timer));
  }
  async close(code = 1000, reason = '') { if (!this.socket) return; const socket = this.socket; this.socket = null; await new Promise((resolve) => { socket.addEventListener('close', resolve, { once: true }); socket.close(code, reason); setTimeout(resolve, 250).unref?.(); }); }
}
