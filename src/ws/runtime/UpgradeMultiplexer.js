'use strict';

export const UPGRADE_OUTCOME = Object.freeze({
  PASS: 'pass',
  ACCEPT: 'accept',
  REJECT: 'reject'
});

function normalizeOutcome(value) {
  if (value === UPGRADE_OUTCOME.ACCEPT || value?.outcome === UPGRADE_OUTCOME.ACCEPT || value?.accepted === true) {
    return UPGRADE_OUTCOME.ACCEPT;
  }
  if (value === UPGRADE_OUTCOME.REJECT || value?.outcome === UPGRADE_OUTCOME.REJECT || value?.rejected === true) {
    return UPGRADE_OUTCOME.REJECT;
  }
  return UPGRADE_OUTCOME.PASS;
}

function writeRejection(socket, status, message) {
  if (!socket || socket.destroyed) return;
  const reason = String(message || 'Upgrade Rejected').replace(/[\r\n]+/g, ' ').slice(0, 180);
  try {
    socket.end?.(
      `HTTP/1.1 ${status} ${reason}\r\n` +
      'Connection: close\r\n' +
      'Content-Type: text/plain; charset=utf-8\r\n' +
      `Content-Length: ${Buffer.byteLength(reason)}\r\n\r\n${reason}`
    );
  } catch {
    try { socket.destroy?.(); } catch {}
  }
}

export class UpgradeMultiplexer {
  constructor(options = {}) {
    this.timeoutMs = Math.max(0, Number(options.timeoutMs) || 10_000);
    this.rejectUnhandled = options.rejectUnhandled === true;
    this.endpoints = [];
    this.attachments = new Map();
    this.closed = false;
    this.stats = { upgrades: 0, accepted: 0, rejected: 0, passed: 0, failed: 0, timedOut: 0 };
  }

  register(name, handler, options = {}) {
    if (this.closed) throw new Error('UpgradeMultiplexer is closed');
    if (typeof handler !== 'function') throw new TypeError('Upgrade endpoint handler must be a function');
    const endpoint = {
      id: options.id || Symbol(String(name || 'upgrade-endpoint')),
      name: String(name || handler.name || 'anonymous'),
      handler,
      matches: typeof options.matches === 'function' ? options.matches : null,
      priority: Number(options.priority) || 0
    };
    this.endpoints.push(endpoint);
    this.endpoints.sort((a, b) => b.priority - a.priority);
    return () => this.unregister(endpoint.id);
  }

  unregister(id) {
    const index = this.endpoints.findIndex((endpoint) => endpoint.id === id || endpoint.name === id);
    if (index === -1) return false;
    this.endpoints.splice(index, 1);
    return true;
  }

  attach(server) {
    if (!server?.on) throw new TypeError('UpgradeMultiplexer.attach requires an HTTP server/EventEmitter');
    if (this.attachments.has(server)) return this;
    const handler = (req, socket, head) => { void this.handle(req, socket, head); };
    server.on('upgrade', handler);
    this.attachments.set(server, handler);
    return this;
  }

  detach(server) {
    const handler = this.attachments.get(server);
    if (!handler) return false;
    if (typeof server.off === 'function') server.off('upgrade', handler);
    else server.removeListener?.('upgrade', handler);
    this.attachments.delete(server);
    return true;
  }

  async handle(req, socket, head) {
    if (this.closed) {
      writeRejection(socket, 503, 'Upgrade service closed');
      return UPGRADE_OUTCOME.REJECT;
    }
    this.stats.upgrades++;

    for (const endpoint of this.endpoints) {
      let matches = true;
      try { if (endpoint.matches) matches = await endpoint.matches(req, socket, head); }
      catch { matches = false; }
      if (!matches) continue;

      try {
        const operation = Promise.resolve(endpoint.handler(req, socket, head));
        let value;
        if (this.timeoutMs > 0) {
          value = await Promise.race([
            operation,
            new Promise((_, reject) => {
              const timer = setTimeout(() => {
                const error = new Error(`Upgrade endpoint "${endpoint.name}" timed out`);
                error.code = 'WS_UPGRADE_TIMEOUT';
                reject(error);
              }, this.timeoutMs);
              timer.unref?.();
              operation.finally(() => clearTimeout(timer)).catch(() => {});
            })
          ]);
        } else value = await operation;

        const outcome = normalizeOutcome(value);
        if (outcome === UPGRADE_OUTCOME.ACCEPT) {
          this.stats.accepted++;
          return outcome;
        }
        if (outcome === UPGRADE_OUTCOME.REJECT) {
          this.stats.rejected++;
          return outcome;
        }
      } catch (error) {
        this.stats.failed++;
        if (error?.code === 'WS_UPGRADE_TIMEOUT') this.stats.timedOut++;
        writeRejection(socket, 500, 'Upgrade handler failed');
        this.stats.rejected++;
        return UPGRADE_OUTCOME.REJECT;
      }
    }

    this.stats.passed++;
    if (this.rejectUnhandled) {
      writeRejection(socket, 404, 'No WebSocket endpoint');
      this.stats.rejected++;
      return UPGRADE_OUTCOME.REJECT;
    }
    return UPGRADE_OUTCOME.PASS;
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    for (const server of Array.from(this.attachments.keys())) this.detach(server);
    this.endpoints.length = 0;
  }

  snapshot() {
    return {
      closed: this.closed,
      timeoutMs: this.timeoutMs,
      rejectUnhandled: this.rejectUnhandled,
      attachedServers: this.attachments.size,
      endpoints: this.endpoints.map(({ name, priority }) => ({ name, priority })),
      stats: { ...this.stats }
    };
  }
}

export default UpgradeMultiplexer;
