'use strict';

let router = null;
export function setWsRouter(value) { router = value; return value; }
export function getWsRouter() { if (!router) throw new Error('RawNode WebSocket router has not been bound.'); return router; }

export class WsRouteFacade {
  static setRouter(value) { setWsRouter(value); return this; }
  static getRouter() { return getWsRouter(); }
  static use(...args) { return getWsRouter().use(...args); }
  static namespace(...args) { return getWsRouter().namespace(...args); }
  static group(...args) { return getWsRouter().group(...args); }
  static command(...args) { return getWsRouter().command(...args); }
  static event(...args) { return getWsRouter().event(...args); }
  static on(...args) { return getWsRouter().event(...args); }
  static outbound(...args) { return getWsRouter().outbound(...args); }
  static publishes(...args) { return getWsRouter().publishes(...args); }
  static connection(...args) { return getWsRouter().connection(...args); }
  static disconnect(...args) { return getWsRouter().disconnect(...args); }
  static socketError(...args) { return getWsRouter().socketError(...args); }
  static namespaceError(...args) { return getWsRouter().namespaceError(...args); }
  static list() { return getWsRouter().list(); }
  static named(name) { return getWsRouter().named(name); }
  static clientManifest(options = {}) { return getWsRouter().clientManifest(options); }
  static clientFingerprint(options = {}) { return getWsRouter().clientFingerprint(options); }
}

export default WsRouteFacade;


