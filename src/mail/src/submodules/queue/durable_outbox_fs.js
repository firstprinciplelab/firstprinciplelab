'use strict';

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');

function safeJson(line) {
  try { return JSON.parse(line); } catch { return null; }
}

async function* readJsonLines(file) {
  try {
    const stream = fs.createReadStream(file, { encoding: 'utf8' });
    let buf = '';
    for await (const chunk of stream) {
      buf += chunk;
      let idx = buf.indexOf('\n');
      while (idx !== -1) {
        const line = buf.slice(0, idx).trim();
        buf = buf.slice(idx + 1);
        idx = buf.indexOf('\n');
        if (line) yield safeJson(line);
      }
    }
    if (buf.trim()) yield safeJson(buf.trim());
  } catch (err) {
    if (err && err.code === 'ENOENT') return;
    throw err;
  }
}

/**
 * DurableOutboxFS — async, backpressure-safe local outbox.
 *
 * Public methods remain the same names as the legacy class, but return promises.
 * Mailer has been updated to await them; callers that did not await still get a
 * queued append without sync event-loop blocking.
 */
class DurableOutboxFS {
  constructor(dir, options = {}) {
    this.dir = path.resolve(dir || options.dir || path.join(process.cwd(), 'var', 'mail-outbox'));
    this.pendingFile = path.join(this.dir, 'pending.jl');
    this.deliveredFile = path.join(this.dir, 'delivered.jl');
    this.attachDir = path.join(this.dir, 'attachments');
    this.fsync = options.fsync === true;
    this._ready = null;
    this._pendingChain = Promise.resolve();
    this._deliveredChain = Promise.resolve();
  }

  async init() {
    if (!this._ready) {
      this._ready = Promise.all([
        fsp.mkdir(this.attachDir, { recursive: true }),
        fsp.mkdir(this.dir, { recursive: true }),
      ]).then(async () => {
        await Promise.all([this._touch(this.pendingFile), this._touch(this.deliveredFile)]);
      });
    }
    await this._ready;
    return this;
  }

  async appendPending(record) {
    await this.init();
    const line = JSON.stringify(record) + '\n';
    this._pendingChain = this._pendingChain.then(() => this._append(this.pendingFile, line));
    return this._pendingChain;
  }

  async appendDelivered(idemKey) {
    await this.init();
    const line = JSON.stringify({ idemKey, ts: Date.now() }) + '\n';
    this._deliveredChain = this._deliveredChain.then(() => this._append(this.deliveredFile, line));
    return this._deliveredChain;
  }

  async readPending() {
    await this.init();
    const out = [];
    for await (const rec of readJsonLines(this.pendingFile)) if (rec) out.push(rec);
    return out;
  }

  async readDeliveredSet() {
    await this.init();
    const out = new Set();
    for await (const rec of readJsonLines(this.deliveredFile)) {
      if (rec && rec.idemKey) out.add(rec.idemKey);
    }
    return out;
  }

  attachmentPath(id) {
    return path.join(this.attachDir, String(id || '').replace(/[\\/\0]/g, '_'));
  }

  async writeAttachment(id, input) {
    await this.init();
    const file = this.attachmentPath(id);
    if (Buffer.isBuffer(input) || typeof input === 'string' || input instanceof Uint8Array) {
      await fsp.writeFile(file, input);
      return file;
    }
    if (input && typeof input.pipe === 'function') {
      const { pipeline } = require('node:stream/promises');
      await pipeline(input, fs.createWriteStream(file));
      return file;
    }
    await fsp.writeFile(file, Buffer.alloc(0));
    return file;
  }

  async close() {
    await Promise.all([this._pendingChain, this._deliveredChain]);
  }

  async _touch(file) {
    const fh = await fsp.open(file, 'a');
    await fh.close();
  }

  async _append(file, line) {
    if (!this.fsync) return fsp.appendFile(file, line);
    const fh = await fsp.open(file, 'a');
    try {
      await fh.write(line);
      await fh.sync();
    } finally {
      await fh.close();
    }
  }
}

module.exports = { DurableOutboxFS };
