'use strict';

import { HttpHarness } from './HttpHarness.mjs';
import { TcpHarness } from './TcpHarness.mjs';
import { UdpHarness } from './UdpHarness.mjs';
import { WebSocketHarness } from './WebSocketHarness.mjs';

export class RawNodeHarness {
  constructor(application, options = {}) { this.app = application; this.options = options; this.cleanups = []; this.started = false; }
  async boot() {
    if (this.started) return this;
    for (const method of ['register', 'boot', 'start']) if (typeof this.app?.[method] === 'function') await this.app[method]();
    this.started = true;
    return this;
  }
  resolve(binding, fallback = null) { try { return this.app?.resolve?.(binding) ?? fallback; } catch { return fallback; } }
  replace(binding, value) {
    const container = this.app?.container || this.app;
    if (typeof container?.instance === 'function') container.instance(binding, value);
    else if (typeof container?.bind === 'function') container.bind(binding, () => value);
    else throw new Error('RawNode application container cannot replace bindings.');
    return this;
  }
  async http(target = null, options = {}) { await this.boot(); const harness = new HttpHarness(target || this.resolve('http.server') || this.app, options); await harness.start(); this.cleanups.push(() => harness.close()); return harness; }
  async tcp(target = null, options = {}) { await this.boot(); const harness = new TcpHarness(target || this.resolve('tcp.server'), options); await harness.start(); this.cleanups.push(() => harness.close()); return harness; }
  async udp(target = null, options = {}) { await this.boot(); const harness = new UdpHarness(target || this.resolve('udp.handler'), options); await harness.start(); this.cleanups.push(() => harness.close()); return harness; }
  websocket(url, options = {}) { const harness = new WebSocketHarness(url, options); this.cleanups.push(() => harness.close()); return harness; }
  async close() {
    const errors = [];
    for (const cleanup of this.cleanups.splice(0).reverse()) try { await cleanup(); } catch (error) { errors.push(error); }
    for (const method of ['teardown', 'close', 'stop']) if (typeof this.app?.[method] === 'function') try { await this.app[method](); } catch (error) { errors.push(error); }
    this.started = false;
    if (errors.length) throw new AggregateError(errors, 'RawNode harness cleanup failed.');
  }
}
