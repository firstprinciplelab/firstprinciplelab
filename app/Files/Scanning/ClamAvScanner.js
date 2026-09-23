'use strict';

import net from 'node:net';
import { once } from 'node:events';
import FileScanner from './FileScanner.js';
import ClamAvHealthProbe from './ClamAvHealthProbe.js';

function connectionOptions(options) {
  return options.socketPath
    ? { path: options.socketPath }
    : { host: options.host, port: options.port };
}

export class ClamAvScanner extends FileScanner {
  constructor(options = {}) {
    super({ id: 'clamav', required: options.required === true });
    this.options = {
      socketPath: options.socketPath || null,
      host: options.host || '127.0.0.1',
      port: Number(options.port || 3310),
      timeoutMs: Math.max(1_000, Number(options.timeoutMs || 120_000)),
      healthTimeoutMs: Math.max(100, Number(options.healthTimeoutMs || 2_000)),
      maxChunkBytes: Math.max(1024, Number(options.maxChunkBytes || 64 * 1024)),
    };
    this.probe = new ClamAvHealthProbe({
      socket: this.options.socketPath,
      host: this.options.host,
      port: this.options.port,
      timeoutMs: this.options.healthTimeoutMs,
    });
  }

  health() { return this.probe.ping(); }

  async scan(context = {}) {
    const socket = net.createConnection(connectionOptions(this.options));
    socket.setTimeout(this.options.timeoutMs, () => {
      socket.destroy(new Error('ClamAV scan timed out.'));
    });
    let response = '';
    socket.setEncoding('utf8');
    socket.on('data', (chunk) => { response += chunk; });
    await once(socket, 'connect');
    socket.write('zINSTREAM\0');

    const stream = await context.openStream();
    for await (const chunk of stream) {
      const value = Buffer.from(chunk);
      for (let offset = 0; offset < value.length; offset += this.options.maxChunkBytes) {
        const part = value.subarray(offset, offset + this.options.maxChunkBytes);
        const length = Buffer.allocUnsafe(4);
        length.writeUInt32BE(part.length, 0);
        if (!socket.write(length)) await once(socket, 'drain');
        if (!socket.write(part)) await once(socket, 'drain');
      }
    }
    const end = Buffer.alloc(4);
    socket.end(end);
    await once(socket, 'close');

    const normalized = response.replace(/\0/g, '').trim();
    const infected = /FOUND$/i.test(normalized);
    const ok = /OK$/i.test(normalized);
    return Object.freeze({
      scanner: this.id,
      status: infected ? 'FAIL' : ok ? 'PASS' : 'ERROR',
      findings: infected
        ? Object.freeze([{ code: 'MALWARE_FOUND', message: normalized }])
        : Object.freeze([]),
      response: normalized.slice(0, 1000),
    });
  }
}

export default ClamAvScanner;
