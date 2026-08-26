'use strict';

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const EventEmitter = require('node:events');

const scryptAsync = promisify(crypto.scrypt);
const JOURNAL_VERSION = 2;

function clone(v) {
  return JSON.parse(JSON.stringify(v));
}

function safeJSON(s) {
  try { return JSON.parse(s); } catch { return null; }
}

function checksum(payload) {
  return crypto.createHash('sha256').update(payload).digest('base64url');
}

class FSJournalStore extends EventEmitter {
  constructor({ dir, encrypt, fsync = false, compactEvery = 0 } = {}) {
    super();
    this._dir = path.resolve(dir || '.mailqueue');
    this._file = path.join(this._dir, 'journal.ndjson');
    this._snapshotFile = path.join(this._dir, 'snapshot.json');
    this._enc = encrypt && encrypt.passphrase ? { pass: String(encrypt.passphrase), key: null } : null;
    this._fsync = fsync === true;
    this._compactEvery = Number.isFinite(Number(compactEvery)) ? Math.max(0, Number(compactEvery) | 0) : 0;
    this._appendChain = Promise.resolve();
    this._seen = new Map();
    this._jobs = new Map();
    this._ready = false;
    this._writes = 0;
  }

  async init() {
    await fsp.mkdir(this._dir, { recursive: true });
    await this._touch(this._file);
    if (this._enc) await this._deriveKey();
    await this._replaySnapshot();
    await this._replayJournal();
    this._ready = true;

    const pending = [];
    const now = Date.now();
    for (const j of this._jobs.values()) {
      if (j && (j.state === 'queued' || j.state === 'scheduled' || j.state === 'retry' || j.state === 'inflight')) {
        pending.push({ ...j, state: 'queued', runAt: Math.min(now + 5, j.runAt | 0 || now) });
      }
    }

    const seen = [];
    for (const [key, expiresAt] of this._seen) if (expiresAt > now) seen.push({ key, expiresAt });
    return { pending, seen };
  }

  async put(job) {
    this._jobs.set(job.id, clone(job));
    await this._append({ op: 'put', job });
  }

  async update(job) {
    const prev = this._jobs.get(job.id) || {};
    const next = { ...prev, id: job.id, state: job.state, runAt: job.runAt, attempts: job.attempts, updatedAt: job.updatedAt };
    this._jobs.set(job.id, next);
    await this._append({ op: 'update', job: next });
  }

  async markDone(id, meta) {
    const j = this._jobs.get(id) || { id };
    j.state = 'done';
    j.updatedAt = Date.now();
    this._jobs.set(id, j);
    await this._append({ op: 'done', id, meta: meta || {} });
  }

  async dead(job, reason) {
    const j = this._jobs.get(job.id) || job;
    j.state = 'dead';
    j.reason = reason || 'dead';
    j.updatedAt = Date.now();
    this._jobs.set(job.id, j);
    await this._append({ op: 'dead', id: job.id, reason: j.reason });
  }

  async markSeen(key, expiresAt) {
    this._seen.set(String(key), Number(expiresAt) | 0);
    await this._append({ op: 'seen', key: String(key), expiresAt: Number(expiresAt) | 0 });
  }

  async get(id) {
    await this.init();
    const value = this._jobs.get(String(id));
    return value ? clone(value) : null;
  }

  async list(options = {}) {
    await this.init();
    let jobs = Array.from(this._jobs.values());
    const states = normalizeStates(options.state ?? options.states);
    if (states.size) jobs = jobs.filter((job) => states.has(String(job.state)));
    if (options.tenant != null) jobs = jobs.filter((job) => String(job.tenant) === String(options.tenant));
    if (options.before != null) jobs = jobs.filter((job) => Number(job.updatedAt || job.createdAt || 0) < Number(options.before));
    jobs.sort((a, b) => Number(b.updatedAt || b.createdAt || 0) - Number(a.updatedAt || a.createdAt || 0));
    const offset = Math.max(0, Number(options.offset) || 0);
    const limit = Math.max(1, Math.min(10000, Number(options.limit) || 100));
    return { total: jobs.length, offset, limit, jobs: jobs.slice(offset, offset + limit).map(clone) };
  }

  async remove(id) {
    await this.init();
    const key = String(id);
    const removed = this._jobs.delete(key);
    if (removed) await this._append({ op: 'remove', id: key, ts: Date.now() });
    return { id: key, removed };
  }

  async prune(options = {}) {
    await this.init();
    const before = Number(options.before ?? Date.now());
    const states = normalizeStates(options.states ?? options.state ?? ['done', 'dead']);
    const limit = Math.max(1, Math.min(100000, Number(options.limit) || 10000));
    const removed = [];
    for (const [id, job] of this._jobs) {
      if (removed.length >= limit) break;
      if (states.size && !states.has(String(job.state))) continue;
      if (Number(job.updatedAt || job.createdAt || 0) >= before) continue;
      this._jobs.delete(id);
      removed.push(id);
    }
    if (removed.length) await this._append({ op: 'prune', ids: removed, ts: Date.now() });
    return { ok: true, count: removed.length, removed };
  }

  async compact() {
    await fsp.mkdir(this._dir, { recursive: true });
    const snapshot = {
      version: JOURNAL_VERSION,
      ts: Date.now(),
      jobs: Array.from(this._jobs.values()),
      seen: Array.from(this._seen.entries()).map(([key, expiresAt]) => ({ key, expiresAt })),
    };
    const tmp = `${this._snapshotFile}.${process.pid}.${Date.now()}.tmp`;
    await fsp.writeFile(tmp, JSON.stringify(snapshot));
    await fsp.rename(tmp, this._snapshotFile);
    await fsp.writeFile(this._file, '');
    this._writes = 0;
    return { ok: true, jobs: snapshot.jobs.length, seen: snapshot.seen.length };
  }

  async close() {
    await this._appendChain;
  }

  async _touch(file) {
    const fh = await fsp.open(file, 'a');
    await fh.close();
  }

  async _replaySnapshot() {
    try {
      const raw = await fsp.readFile(this._snapshotFile, 'utf8');
      const snap = safeJSON(raw);
      if (!snap || typeof snap !== 'object') return;
      for (const job of snap.jobs || []) if (job && job.id) this._jobs.set(job.id, job);
      for (const rec of snap.seen || []) if (rec && rec.key) this._seen.set(String(rec.key), Number(rec.expiresAt) | 0);
    } catch (err) {
      if (!err || err.code !== 'ENOENT') throw err;
    }
  }

  async _replayJournal() {
    const rs = fs.createReadStream(this._file, { encoding: 'utf8' });
    let buf = '';
    for await (const chunk of rs) {
      buf += chunk;
      let idx = buf.indexOf('\n');
      while (idx !== -1) {
        const line = buf.slice(0, idx);
        await this._applyLine(line);
        buf = buf.slice(idx + 1);
        idx = buf.indexOf('\n');
      }
    }
    if (buf.length > 0) await this._applyLine(buf);
  }

  async _applyLine(line) {
    const s = String(line || '').trim();
    if (!s) return;

    const rec = await this._decodeRecord(s);
    if (!rec || typeof rec !== 'object') return;

    const op = rec.op;
    if (op === 'put' || op === 'update') {
      const j = rec.job || {};
      const prev = this._jobs.get(j.id) || {};
      if (j.id) this._jobs.set(j.id, { ...prev, ...j });
    } else if (op === 'done') {
      const j = this._jobs.get(rec.id) || { id: rec.id };
      j.state = 'done';
      j.updatedAt = Date.now();
      this._jobs.set(rec.id, j);
    } else if (op === 'dead') {
      const j = this._jobs.get(rec.id) || { id: rec.id };
      j.state = 'dead';
      j.reason = rec.reason || 'dead';
      j.updatedAt = Date.now();
      this._jobs.set(rec.id, j);
    } else if (op === 'seen') {
      this._seen.set(String(rec.key), Number(rec.expiresAt) | 0);
    } else if (op === 'remove') {
      this._jobs.delete(String(rec.id));
    } else if (op === 'prune') {
      for (const id of rec.ids || []) this._jobs.delete(String(id));
    }
  }

  async _append(obj) {
    const encoded = await this._encodeRecord(obj);
    const line = encoded + '\n';
    this._appendChain = this._appendChain.then(async () => {
      if (!this._fsync) {
        await fsp.appendFile(this._file, line);
      } else {
        const fh = await fsp.open(this._file, 'a');
        try {
          await fh.write(line);
          await fh.sync();
        } finally {
          await fh.close();
        }
      }
      this._writes += 1;
      if (this._compactEvery > 0 && this._writes >= this._compactEvery) await this.compact();
    });
    return this._appendChain;
  }

  async _deriveKey() {
    if (!this._enc || this._enc.key) return this._enc && this._enc.key;
    this._enc.key = await scryptAsync(this._enc.pass, 'rnmail-fsjournal', 32);
    return this._enc.key;
  }

  async _encodeRecord(obj) {
    const payload = JSON.stringify(obj);
    const frame = { v: JOURNAL_VERSION, payload, sum: checksum(payload) };
    if (!this._enc) return JSON.stringify(frame);

    const key = await this._deriveKey();
    const nonce = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, nonce);
    const enc = Buffer.concat([cipher.update(JSON.stringify(frame)), cipher.final()]);
    const tag = cipher.getAuthTag();
    return 'ENC:2:' + nonce.toString('base64') + ':' + enc.toString('base64') + ':' + tag.toString('base64');
  }

  async _decodeRecord(line) {
    if (line.startsWith('ENC:2:')) {
      const key = await this._deriveKey();
      const parts = line.split(':');
      const nonce = Buffer.from(parts[2] || '', 'base64');
      const enc = Buffer.from(parts[3] || '', 'base64');
      const tag = Buffer.from(parts[4] || '', 'base64');
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, nonce);
      decipher.setAuthTag(tag);
      const raw = Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8');
      return this._decodeFrame(raw);
    }

    // Backward compatibility with v1 encrypted lines.
    if (line.startsWith('ENC:1:')) return this._decodeV1(line);

    return this._decodeFrame(line);
  }

  _decodeFrame(raw) {
    const frame = safeJSON(raw);
    if (!frame) return null;
    if (frame.v === JOURNAL_VERSION && typeof frame.payload === 'string') {
      if (frame.sum && frame.sum !== checksum(frame.payload)) {
        this.emit('corrupt-record', { reason: 'checksum_mismatch' });
        return null;
      }
      return safeJSON(frame.payload);
    }
    // Old plaintext journal line.
    return frame;
  }

  async _decodeV1(line) {
    const pass = this._enc && this._enc.pass;
    if (!pass) return null;
    const key = await this._deriveKey();
    const parts = line.split(':');
    const nonce = Buffer.from(parts[2] || '', 'base64');
    const enc = Buffer.from(parts[3] || '', 'base64');
    const tag = Buffer.from(parts[4] || '', 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, nonce);
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(enc), decipher.final()]);
    return safeJSON(plain.toString('utf8'));
  }
}

function normalizeStates(value) {
  const list = Array.isArray(value) ? value : value == null ? [] : String(value).split(',');
  return new Set(list.map((item) => String(item).trim()).filter(Boolean));
}

module.exports = FSJournalStore;
