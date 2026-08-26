'use strict';

export class UdpStudioRuntime {
  constructor(options = {}) {
    this.base = String(options.base || '').replace(/\/+$/, '');
    this.token = String(options.token || '');
    this.snapshotValue = options.snapshot || null;
    this.controller = new AbortController();
  }

  headers() {
    return this.token
      ? { authorization: `Bearer ${this.token}` }
      : {};
  }

  async request(path) {
    const response = await fetch(`${this.base}${path}`, {
      headers: this.headers(),
      signal: this.controller.signal,
      cache: 'no-store',
      credentials: 'same-origin',
    });
    if (!response.ok) {
      throw new Error(`UDP Studio request failed with ${response.status}.`);
    }
    return response.json();
  }

  doctor() { return this.request('/internal/udp-studio/health'); }
  catalog() { return this.request('/internal/udp-studio/catalog'); }
  graph() { return this.request('/internal/udp-studio/graph'); }
  manifest() { return this.request('/internal/udp-studio/manifest'); }

  snapshot() {
    return this.snapshotValue || Object.freeze({
      controlPlane: 'http-or-websocket',
      rawUdp: false,
      listenerOwned: false,
    });
  }

  close() { this.controller.abort(); }
}

export default UdpStudioRuntime;
