'use strict';

export class RawSocketClient extends EventTarget {
  constructor(url = '', options = {}) {
    super(); this.url = url; this.options = options; this.connected = false; this.id = 'validation-socket';
  }
  async connect() { this.connected = true; this.dispatchEvent(new Event('connect')); return this; }
  async disconnect() { this.connected = false; this.dispatchEvent(new Event('disconnect')); }
  on(name, handler) { this.addEventListener(name, (event) => handler(event.detail)); return this; }
  off() { return this; }
  emit(_name, _payload, acknowledgement) { acknowledgement?.({ ok: true }); return true; }
  async request() { return { ok: true }; }
  namespace() { return this; }
}
export function defineClientWsRoutes(callback) {
  const routes = { namespace() { return routes; }, event() { return routes; }, on() { return routes; } };
  callback?.(routes);
  return routes;
}
export default RawSocketClient;
