'use strict';

import { TcpManager, loadTlsOptions } from './TcpManager.js';
import { Tcp } from './Facades/Tcp.js';
import { EventBridge } from './EventBridge.js';
import { TcpDoctorCommand, TcpRoutesCommand, TcpEventsCommand, TcpConnectionsCommand, TcpBenchCommand, TcpProtocolCommand, MakeTcpControllerCommand, MakeTcpHandlerCommand, MakeTcpMiddlewareCommand, MakeTcpPolicyCommand } from '../console/commands.js';

function safeResolve(app, key, fallback = null) { try { return app?.resolve?.(key) ?? fallback; } catch { return fallback; } }
function configGet(config, key, fallback) { try { const value = config?.get?.(key); return value === undefined ? fallback : value; } catch { return fallback; } }

export class TcpServiceProvider {
  static dependencies = ['app'];
  static priority = 10;

  constructor(app) { this.app = app; this._manager = null; this._bridges = []; }

  register() {
    const app = this.app;
    app.singleton('tcp.manager', () => {
      if (this._manager) return this._manager;
      const config = safeResolve(app, 'config');
      const tcpConfig = configGet(config, 'tcp', {}) || {};
      this._manager = new TcpManager(tcpConfig, {
        container: app.container || app,
        httpApp: safeResolve(app, 'http.app') || safeResolve(app, 'http'),
        udpApp: safeResolve(app, 'udp'),
        logger: safeResolve(app, 'logger', console),
      });
      return this._manager;
    });
    app.singleton('tcp', () => app.resolve('tcp.manager').skin());
    app.singleton('tcp.io', () => app.resolve('tcp'));
    app.singleton('io.tcp', () => app.resolve('tcp'));
    app.singleton('tcp.router', () => (options = {}) => app.resolve('tcp.manager').router('default', options));
    app.singleton('tcp.server', () => (options = {}) => app.resolve('tcp.manager').server('default', options));
    app.singleton('tcp.client', () => (options = {}) => app.resolve('tcp.manager').client('default', options));
    app.singleton('tcp.listen', () => (name = 'default', options = {}) => app.resolve('tcp.manager').listen(name, options));
    app.singleton('tcp.health', () => () => app.resolve('tcp.manager').health());
    app.singleton('tcp.metrics', () => () => app.resolve('tcp').metricsSnapshot?.());

    if (typeof app.tcp !== 'function') Object.defineProperty(app, 'tcp', { configurable: true, value: (name = 'default') => app.resolve('tcp.manager').server(name) });
    if (typeof app.tcpServer !== 'function') Object.defineProperty(app, 'tcpServer', { configurable: true, value: (name = 'default') => app.resolve('tcp.manager').server(name) });
    if (typeof app.tcpClient !== 'function') Object.defineProperty(app, 'tcpClient', { configurable: true, value: (name = 'default') => app.resolve('tcp.manager').client(name) });

    Tcp.setApplication(app);
    const commands = [TcpDoctorCommand, TcpRoutesCommand, TcpEventsCommand, TcpConnectionsCommand, TcpBenchCommand, TcpProtocolCommand, MakeTcpControllerCommand, MakeTcpHandlerCommand, MakeTcpMiddlewareCommand, MakeTcpPolicyCommand];
    for (const Command of commands) {
      const key = `tcp.command.${Command.name}`;
      app.singleton(key, () => new Command(app));
      try { app.tag?.(key, 'console.command'); } catch { try { app.container?.tag?.(key, 'console.command'); } catch {} }
    }
  }

  async boot() {
    const config = safeResolve(this.app, 'config');
    const manager = this.app.resolve('tcp.manager');
    const defaultName = configGet(config, 'tcp.default', 'default');
    if (configGet(config, 'tcp.autoStart', false) === true) await manager.listen(defaultName);
    const events = safeResolve(this.app, 'events');
    if (events) {
      let server = manager._servers.get(defaultName) || null;
      const raw = manager.connectionConfig(defaultName);
      const type = raw.type || raw.driver || 'server';
      if (!server && !['client', 'rpc-client'].includes(type)) server = manager.server(defaultName);
      const skin = manager._skins.get(defaultName) || server?.tcpSkin || null;
      if (skin || server) this._bridges.push(new EventBridge({ events, skin, server }).attach());
    }
  }

  async teardown() {
    for (const bridge of this._bridges.splice(0)) bridge.close();
    await this._manager?.close?.();
  }

  static loadTlsOptions(config = {}) { return loadTlsOptions(config); }
}

export default TcpServiceProvider;
