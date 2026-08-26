'use strict';

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');

function parseJsonLine(line) {
  try { return JSON.parse(line); } catch { return null; }
}

/**
 * EventLogFS — async JSONL webhook/event log.
 *
 * Replaces sync mkdir/write/read calls with append-queued writes and streaming
 * reads so webhook paths never block the event loop on disk I/O.
 */
class EventLogFS {
  constructor(dir, options = {}) {
    this.dir = path.resolve(dir || options.dir || path.join(process.cwd(), 'var', 'mail-events'));
    this.file = path.join(this.dir, options.file || 'events.jl');
    this.maxRead = Number.isFinite(Number(options.maxRead)) ? Math.max(1, Number(options.maxRead) | 0) : 10000;
    this._ready = null;
    this._writeChain = Promise.resolve();
  }

  async init() {
    if (!this._ready) {
      this._ready = fsp.mkdir(this.dir, { recursive: true })
        .then(() => fsp.open(this.file, 'a'))
        .then((fh) => fh.close());
    }
    await this._ready;
    return this;
  }

  async append(event) {
    await this.init();
    const record = { ts: Date.now(), ...(event || {}) };
    const line = JSON.stringify(record) + '\n';
    this._writeChain = this._writeChain.then(() => fsp.appendFile(this.file, line));
    return this._writeChain.then(() => record);
  }

  async readAll(options = {}) {
    const limit = Number.isFinite(Number(options.limit)) ? Math.max(1, Number(options.limit) | 0) : this.maxRead;
    const out = [];
    for await (const event of this.iterate({ limit })) out.push(event);
    return out;
  }

  async *iterate(options = {}) {
    await this.init();
    const limit = Number.isFinite(Number(options.limit)) ? Math.max(1, Number(options.limit) | 0) : this.maxRead;
    let count = 0;
    let buf = '';

    const stream = fs.createReadStream(this.file, { encoding: 'utf8' });
    for await (const chunk of stream) {
      buf += chunk;
      let idx = buf.indexOf('\n');
      while (idx !== -1) {
        const line = buf.slice(0, idx).trim();
        buf = buf.slice(idx + 1);
        idx = buf.indexOf('\n');
        if (!line) continue;
        const parsed = parseJsonLine(line);
        if (parsed) {
          yield parsed;
          count += 1;
          if (count >= limit) return;
        }
      }
    }
    if (buf.trim() && count < limit) {
      const parsed = parseJsonLine(buf.trim());
      if (parsed) yield parsed;
    }
  }

  async close() {
    await this._writeChain;
  }
}

module.exports = { EventLogFS };
