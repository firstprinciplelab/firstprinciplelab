'use strict';

// src/console/commands/ServeCommand.js

import { Command } from '../Command.js';
import { runWithConsoleServerHandoff } from '../execution/ConsoleBootContext.js';

function safeResolve(app, key, fallback = null) {
  try { return app?.resolve?.(key) ?? app?.container?.resolve?.(key) ?? fallback; }
  catch { return fallback; }
}

export class ServeCommand extends Command {
  constructor(app) {
    super(app);
    this.signature = 'serve {port}';
    this.description = 'Serve the RawNode unified HTTP + WebSocket + TCP + UDP endpoint';
  }

  async handle() {
    const port = Number(this.argument('port') || process.env.UNIFIED_PORT || process.env.HTTP_PORT || process.env.PORT || 3000);
    if (!Number.isInteger(port) || port < 0 || port > 65_535) {
      throw new RangeError(`Invalid server port [${port}].`);
    }
    const host = process.env.UNIFIED_HOST || process.env.HOST || '127.0.0.1';
    const container = this.app?.container || this.app;
    const provider = safeResolve(this.app, 'unified.provider', null);
    const unified = safeResolve(this.app, 'unified.manager', null)
      || safeResolve(this.app, 'unified.server', null);

    if (!unified || typeof unified.start !== 'function') {
      throw new Error('RawNode UnifiedServerServiceProvider did not register a startable unified.manager.');
    }

    const server = await runWithConsoleServerHandoff(this.app, {
      command: 'serve',
      allowBackgroundStart: true,
      allowBackgroundAutoStart: true,
    }, async () => {
      if (provider && typeof provider.start === 'function') return await provider.start({ host, port });
      return await unified.start({ host, port });
    });

    if (container && typeof container.has === 'function' && !container.has('server')) {
      this.app.instance?.('server', server);
    }
    if (server?.hybrid && container && typeof container.has === 'function' && !container.has('http.hybridServer')) {
      this.app.instance?.('http.hybridServer', server.hybrid);
    }

    const health = server?.health?.() || unified.health?.() || {};
    const address = server?.address?.() || unified.addresses?.()?.primary || { port };
    this.info(`RawNode Unified running on ${host}:${address?.port ?? port}`);
    if (health.protocols?.http?.active) this.info('- HTTP: Ready');
    if (health.protocols?.websocket?.active) this.info('- WebSocket: Ready');
    if (health.protocols?.tcp?.active) this.info('- Raw TCP: Ready');
    if (health.protocols?.udp?.active) this.info('- Reliable UDP: Ready (RUDP)');
    if (health.degraded) this.warning('- Unified endpoint is degraded; run unified:doctor for details.');
    this.line('Press Ctrl+C to stop');

    try {
      await Promise.race([
        this.waitForAbort(),
        new Promise((resolve) => {
          server?.once?.('close', resolve);
          unified?.once?.('close', resolve);
        }),
      ]);
    } finally {
      // Explicit command ownership includes deterministic drain. Provider
      // teardown remains an idempotent final safety net in the launcher.
      try {
        if (provider && typeof provider.close === 'function') await provider.close({ reason: 'console-signal' });
        else if (typeof unified.close === 'function') await unified.close({ reason: 'console-signal' });
      } catch (error) {
        this.warning(`Unified shutdown reported: ${error?.message || error}`);
      }
    }

    return { ok: true, stopped: true, address };
  }
}

export default ServeCommand;
