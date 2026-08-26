'use strict';

import { getUdpClientContractRegistry } from './UdpClientContracts.js';
import { buildUdpClientManifest } from './UdpClientManifest.js';
let router = null;
export function setUdpRouter(value) { router = value; return value; }
export function getUdpRouter() { if (!router) throw new Error('RawNode UDP router has not been bound.'); return router; }
export class UdpRouteFacade {
  static setRouter(value) { setUdpRouter(value); return this; }
  static getRouter() { return getUdpRouter(); }
  static use(...args) { return getUdpRouter().use(...args); }
  static group(...args) { return getUdpRouter().group(...args); }
  static route(...args) { return getUdpRouter().route(...args); }
  static on(...args) { return getUdpRouter().route(...args); }
  static list() { return getUdpRouter().list(); }
  static named(name) { return getUdpRouter().named(name); }


static outbound(path, options = {}) {
  return getUdpClientContractRegistry().outbound(path, { kind: 'datagram', ...options });
}

static clientManifest(options = {}) {
  return buildUdpClientManifest(options);
}

static resetClientContracts() {
  getUdpClientContractRegistry().reset();
  return this;
}
}
export default UdpRouteFacade;
