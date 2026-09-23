'use strict';

import net from 'node:net';

export class ClamAvHealthProbe {
  constructor(options = {}) {
    this.socket = options.socket || options.socketPath || null;
    this.host = options.host || '127.0.0.1';
    this.port = Number(options.port || 3310);
    this.timeoutMs = Math.max(100, Number(options.timeoutMs || 2_000));
  }

  async ping() {
    const started = performance.now();
    const client = this.socket
      ? net.createConnection(this.socket)
      : net.createConnection(this.port, this.host);
    return new Promise((resolve) => {
      let response = '';
      let settled = false;
      const finish = (status, error = null) => {
        if (settled) return;
        settled = true;
        client.destroy();
        resolve(Object.freeze({
          status,
          response: response.trim() || null,
          durationMs: performance.now() - started,
          error: error ? String(error?.message || error) : null,
        }));
      };
      client.setTimeout(this.timeoutMs, () => finish('UNHEALTHY', new Error('ClamAV ping timed out.')));
      client.once('error', (error) => finish('UNHEALTHY', error));
      client.on('data', (chunk) => {
        response += chunk.toString('utf8');
        if (/PONG/i.test(response)) finish('HEALTHY');
      });
      client.once('connect', () => client.write('zPING\0'));
      client.once('end', () => finish(/PONG/i.test(response) ? 'HEALTHY' : 'UNHEALTHY'));
    });
  }
}

export default ClamAvHealthProbe;
