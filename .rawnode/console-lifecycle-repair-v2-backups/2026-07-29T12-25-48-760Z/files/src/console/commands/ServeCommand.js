'use strict';

// src/console/commands/ServeCommand.js

import { Command } from '../Command.js';
import Unified from '#rawnode-unified';

function safeResolve(app, key, fallback = null) {
  try { return app?.resolve?.(key) ?? fallback; } catch { return fallback; }
}

export class ServeCommand extends Command {
  constructor(app) {
    super(app);
    this.signature = 'serve {port}';
    this.description = 'Serve the RawNode unified HTTP + WebSocket + TCP + UDP endpoint';
  }

  async handle() {
    if (this.app && !this.app.isBooted) await this.app.boot();

    const port = Number(this.argument('port') || process.env.UNIFIED_PORT || process.env.HTTP_PORT || process.env.PORT || 3000);
    if (!Number.isInteger(port) || port < 0 || port > 65_535) {
      throw new RangeError(`Invalid server port [${port}].`);
    }
    const host = process.env.UNIFIED_HOST || process.env.HOST || '127.0.0.1';
    const container = this.app.container;

    let unified = container.has('unified.manager') ? this.app.resolve('unified.manager') : null;
    if (!unified) {
      const httpRuntime = safeResolve(this.app, 'http.server.runtime') || safeResolve(this.app, 'http.runtime');
      if (!httpRuntime) {
        throw new Error('RawNode Unified requires HttpServerServiceProvider or an explicit unified.app binding.');
      }
      const unifiedApp = Unified({
        httpApp: httpRuntime,
        wsApp: safeResolve(this.app, 'ws'),
        tcpApp: safeResolve(this.app, 'tcp'),
        udpApp: safeResolve(this.app, 'udp'),
        closeExternal: false,
      });
      unified = unifiedApp.getUnifiedServer();
      if (!container.has('unified.app')) this.app.instance('unified.app', unifiedApp);
      if (!container.has('unified.manager')) this.app.instance('unified.manager', unified);
      if (!container.has('unified')) this.app.instance('unified', unifiedApp);
    }

    const server = await unified.start({ host, port });
    if (!container.has('server')) this.app.instance('server', server);
    if (!container.has('http.hybridServer')) this.app.instance('http.hybridServer', server.hybrid);

    const health = server.health();
    this.info(`RawNode Unified running on ${host}:${server.address()?.port}`);
    if (health.protocols.http.active) this.info('- HTTP: Ready');
    if (health.protocols.websocket.active) this.info('- WebSocket: Ready');
    if (health.protocols.tcp.active) this.info('- Raw TCP: Ready');
    if (health.protocols.udp.active) this.info('- Reliable UDP: Ready (RUDP)');
    if (health.degraded) this.warn?.('- Unified endpoint is degraded; run unified:doctor for details.');
    this.line('Press Ctrl+C to stop');
    return server;
  }
}