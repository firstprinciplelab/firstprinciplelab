'use strict';

import { EventEmitter } from 'node:events';
export {
  UNIFIED_DEFAULTS,
  normalizeUnifiedFactoryOptions,
  normalizeUnifiedStartOptions,
  resolveUnifiedProtocolProfiles,
  parseListenArguments,
} from './unified-core/config/normalizeUnifiedOptions.js';

export default function Unified(options = {}) {
  const manager = globalThis.__RAWNODE_UNIFIED_MANAGER_FACTORY__
    ? globalThis.__RAWNODE_UNIFIED_MANAGER_FACTORY__(options)
    : new FakeUnifiedManager(options);

  const app = new EventEmitter();
  app.http = options.httpApp || app;
  app.ws = options.wsApp || { kind: 'owned-ws' };
  app.tcp = options.tcpApp || { kind: 'owned-tcp' };
  app.udp = options.udpApp || { kind: 'owned-udp' };
  app.unified = manager;
  app.getUnifiedServer = () => manager;
  app.manageSignals = (signalOptions = {}) => {
    const value = {
      options: signalOptions,
      installed: true,
      uninstalled: false,
      uninstall() { this.uninstalled = true; },
    };
    manager.signalManagers.push(value);
    return value;
  };
  app.listen = (...args) => {
    const callback = typeof args.at(-1) === 'function' ? args.at(-1) : null;
    manager.start({ port: args[0], host: typeof args[1] === 'string' ? args[1] : undefined })
      .then(() => callback?.());
    return manager;
  };
  return app;
}

export class FakeUnifiedManager extends EventEmitter {
  constructor(options = {}) {
    super();
    this.options = options;
    this.state = 'idle';
    this.listening = false;
    this.startCalls = [];
    this.closeCalls = [];
    this.signalManagers = [];
    this._address = null;
  }

  async start(options = {}) {
    this.startCalls.push(options);
    this.state = 'listening';
    this.listening = true;
    this._address = {
      address: options.host || options.listen?.host || '127.0.0.1',
      family: 'IPv4',
      port: options.port ?? options.listen?.port ?? 3000,
    };
    this.emit('listening', { addresses: this.addresses() });
    return this;
  }

  async close(options = {}) {
    this.closeCalls.push(options);
    this.state = 'closed';
    this.listening = false;
    this.emit('close', { forced: false });
    return this.health();
  }

  ready() { return Promise.resolve(this); }
  waitForIdle() { return Promise.resolve(true); }
  beginDrain() { this.state = 'draining'; return Promise.resolve(this); }
  addresses() {
    return {
      primary: this._address,
      tcp: this._address,
      udp: this._address,
      http: this._address,
      websocket: this._address,
      rawTcp: this._address,
      sameNumericPort: !!this._address,
    };
  }
  health() {
    return {
      ok: this.state !== 'closed',
      live: this.state !== 'closed',
      ready: this.state === 'listening',
      degraded: false,
      state: this.state,
      addresses: this.addresses(),
    };
  }
  metricsOutput(format = 'snapshot') { return format === 'prometheus' ? 'rawnode_unified_ready 1\n' : { state: this.state }; }
  diagnosticsSnapshot() { return { state: this.state, options: this.options }; }
  snapshot() { return { state: this.state, health: this.health() }; }
}
