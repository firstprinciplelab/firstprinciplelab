'use strict';

import { getTcpClientContractRegistry } from './TcpClientContracts.js';
import { buildTcpClientManifest } from './TcpClientManifest.js';
let router = null;
export function setTcpRouter(value) { router = value; return value; }
export function getTcpRouter() { if (!router) throw new Error('RawNode TCP router has not been bound.'); return router; }
export class TcpRouteFacade {
  static setRouter(value) { setTcpRouter(value); return this; }
  static getRouter() { return getTcpRouter(); }
  static use(...args) { return getTcpRouter().use(...args); }
  static group(...args) { return getTcpRouter().group(...args); }
  static prefix(...args) { return getTcpRouter().prefix(...args); }
  static rpc(...args) { return getTcpRouter().rpc(...args); }
  static event(...args) { return getTcpRouter().event(...args); }
  static any(...args) { return getTcpRouter().any(...args); }
  static get(...args) { return getTcpRouter().get(...args); }
  static post(...args) { return getTcpRouter().post(...args); }
  static put(...args) { return getTcpRouter().put(...args); }
  static patch(...args) { return getTcpRouter().patch(...args); }
  static delete(...args) { return getTcpRouter().delete(...args); }
  static head(...args) { return getTcpRouter().head(...args); }
  static options(...args) { return getTcpRouter().options(...args); }
  static list() { return getTcpRouter().list(); }
  static named(name) { return getTcpRouter().named(name); }


static outbound(event, options = {}) {
  return getTcpClientContractRegistry().outbound(event, options);
}

static clientManifest(options = {}) {
  return buildTcpClientManifest(options);
}

static resetClientContracts() {
  getTcpClientContractRegistry().reset();
  return this;
}
}
export default TcpRouteFacade;
