'use strict';

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');

const SUPPRESS_TYPES = new Set(['bounced', 'complained', 'spamreport', 'unsubscribed', 'dropped']);

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function hashEmail(email) {
  return createHash('sha256').update(normalizeEmail(email)).digest('hex');
}

function parseLine(line) {
  try { return JSON.parse(line); } catch { return null; }
}

async function* readJsonLines(file) {
  try {
    const rs = fs.createReadStream(file, { encoding: 'utf8' });
    let buf = '';
    for await (const chunk of rs) {
      buf += chunk;
      let i = buf.indexOf('\n');
      while (i !== -1) {
        const raw = buf.slice(0, i).trim();
        if (raw) yield parseLine(raw);
        buf = buf.slice(i + 1);
        i = buf.indexOf('\n');
      }
    }
    if (buf.trim()) yield parseLine(buf.trim());
  } catch (err) {
    if (err && err.code === 'ENOENT') return;
    throw err;
  }
}

class MemorySuppressionStore {
  constructor(options = {}) {
    this.entries = new Map();
    this.now = typeof options.now === 'function' ? options.now : () => Date.now();
  }

  async init() { return this; }

  async add(email, reason = 'manual', meta = {}) {
    const key = normalizeEmail(email);
    if (!key) return null;
    const record = {
      email: key,
      reason: String(reason || 'manual'),
      ts: this.now(),
      provider: meta.provider || null,
      messageId: meta.messageId || null,
      tenant: meta.tenant || null,
      listId: meta.listId || null,
      source: meta.source || 'manual',
      meta: meta.meta || null,
    };
    this.entries.set(key, record);
    return record;
  }

  async remove(email, meta = {}) {
    const key = normalizeEmail(email);
    const existed = this.entries.delete(key);
    return { email: key, removed: existed, ts: this.now(), meta };
  }

  async has(email) {
    const key = normalizeEmail(email);
    return this.entries.has(key);
  }

  async get(email) {
    return this.entries.get(normalizeEmail(email)) || null;
  }

  async check(recipients, context = {}) {
    const list = normalizeRecipients(recipients);
    const suppressed = [];
    const allowed = [];
    for (const email of list) {
      const rec = await this.get(email, context);
      if (rec) suppressed.push(rec);
      else allowed.push(email);
    }
    return { ok: suppressed.length === 0, suppressed, allowed };
  }

  async list() {
    return Array.from(this.entries.values()).sort((a, b) => b.ts - a.ts);
  }

  async ingestWebhookEvent(event, meta = {}) {
    const type = String(event && event.type || '').toLowerCase();
    if (!SUPPRESS_TYPES.has(type)) return null;
    const reason = type === 'spamreport' ? 'complained' : type;
    const recipient = event.recipient || event.email || event.to;
    if (!recipient) return null;
    return this.add(recipient, reason, { ...meta, provider: event.provider, messageId: event.messageId, source: 'webhook', meta: event });
  }

  async close() {}
}

class FSSuppressionStore extends MemorySuppressionStore {
  constructor(options = {}) {
    super(options);
    this.dir = path.resolve(options.dir || path.join(process.cwd(), 'var', 'mail-suppressions'));
    this.file = path.join(this.dir, options.file || 'suppressions.ndjson');
    this.snapshotFile = path.join(this.dir, options.snapshotFile || 'suppressions.snapshot.json');
    this.hashEmails = options.hashEmails === true;
    this._appendChain = Promise.resolve();
    this._ready = false;
  }

  async init() {
    if (this._ready) return this;
    await fsp.mkdir(this.dir, { recursive: true });
    await this._replaySnapshot();
    await this._replayJournal();
    this._ready = true;
    return this;
  }

  async add(email, reason = 'manual', meta = {}) {
    await this.init();
    const rec = await super.add(email, reason, meta);
    if (rec) await this._append({ op: 'add', record: this._persistable(rec) });
    return rec;
  }

  async remove(email, meta = {}) {
    await this.init();
    const out = await super.remove(email, meta);
    await this._append({ op: 'remove', email: normalizeEmail(email), ts: out.ts, meta });
    return out;
  }

  async compact() {
    await this.init();
    const records = Array.from(this.entries.values()).map((r) => this._persistable(r));
    const tmp = `${this.snapshotFile}.${process.pid}.${Date.now()}.tmp`;
    await fsp.writeFile(tmp, JSON.stringify({ version: 1, records }, null, 2));
    await fsp.rename(tmp, this.snapshotFile);
    await fsp.writeFile(this.file, '');
    return { ok: true, records: records.length };
  }

  async _replaySnapshot() {
    try {
      const raw = await fsp.readFile(this.snapshotFile, 'utf8');
      const snap = JSON.parse(raw);
      for (const rec of snap.records || []) this._applyPersisted(rec);
    } catch (err) {
      if (!err || err.code !== 'ENOENT') throw err;
    }
  }

  async _replayJournal() {
    for await (const rec of readJsonLines(this.file)) {
      if (!rec || typeof rec !== 'object') continue;
      if (rec.op === 'add' && rec.record) this._applyPersisted(rec.record);
      if (rec.op === 'remove') this.entries.delete(normalizeEmail(rec.email));
    }
  }

  _persistable(record) {
    if (!this.hashEmails) return { ...record };
    return { ...record, emailHash: hashEmail(record.email), email: undefined };
  }

  _applyPersisted(record) {
    if (!record) return;
    const email = normalizeEmail(record.email);
    if (!email && record.emailHash) {
      // Hash-only mode cannot support direct email lookups after restart unless
      // the caller also hashes before lookup. Keep the hash as the map key.
      this.entries.set(String(record.emailHash), { ...record });
      return;
    }
    if (email) this.entries.set(email, { ...record, email });
  }

  _append(record) {
    const line = JSON.stringify(record) + '\n';
    this._appendChain = this._appendChain.then(() => fsp.appendFile(this.file, line));
    return this._appendChain;
  }
}

class RedisSuppressionStore extends MemorySuppressionStore {
  constructor(redis, options = {}) {
    super(options);
    this.redis = redis;
    this.prefix = options.prefix || 'rawnode:mail:suppression:';
    this.ttlSeconds = Number.isFinite(Number(options.ttlSeconds)) ? Number(options.ttlSeconds) : 0;
  }

  _key(email) { return this.prefix + normalizeEmail(email); }

  async add(email, reason = 'manual', meta = {}) {
    const rec = await super.add(email, reason, meta);
    if (!this.redis || !rec) return rec;
    const payload = JSON.stringify(rec);
    if (this.ttlSeconds > 0 && typeof this.redis.set === 'function') {
      await this.redis.set(this._key(email), payload, 'EX', this.ttlSeconds);
    } else if (typeof this.redis.set === 'function') {
      await this.redis.set(this._key(email), payload);
    }
    return rec;
  }

  async remove(email, meta = {}) {
    const out = await super.remove(email, meta);
    if (this.redis && typeof this.redis.del === 'function') await this.redis.del(this._key(email));
    return out;
  }

  async get(email) {
    const local = await super.get(email);
    if (local) return local;
    if (!this.redis || typeof this.redis.get !== 'function') return null;
    const raw = await this.redis.get(this._key(email));
    if (!raw) return null;
    try { return JSON.parse(raw); } catch { return null; }
  }
}

class RawMongoSuppressionStore extends MemorySuppressionStore {
  constructor(mongo, options = {}) {
    super(options);
    this.mongo = mongo;
    this.collection = options.collection || 'mail_suppressions';
  }

  table() {
    if (!this.mongo || typeof this.mongo.table !== 'function') return null;
    return this.mongo.table(this.collection);
  }

  async add(email, reason = 'manual', meta = {}) {
    const rec = await super.add(email, reason, meta);
    const table = this.table();
    if (!table || !rec) return rec;
    if (typeof table.findOneAndUpdate === 'function') {
      await table.findOneAndUpdate({ email: rec.email }, { $set: rec }, { upsert: true });
    } else if (typeof table.update === 'function') {
      await table.where('email', rec.email).update(rec, { upsert: true });
    }
    return rec;
  }

  async remove(email, meta = {}) {
    const out = await super.remove(email, meta);
    const table = this.table();
    if (table && typeof table.where === 'function') await table.where('email', normalizeEmail(email)).delete();
    return out;
  }

  async get(email) {
    const local = await super.get(email);
    if (local) return local;
    const table = this.table();
    if (!table) return null;
    if (typeof table.where === 'function') {
      const q = table.where('email', normalizeEmail(email));
      if (typeof q.first === 'function') return q.first();
      if (typeof q.findOne === 'function') return q.findOne();
    }
    return null;
  }
}

function normalizeRecipients(input) {
  if (!input) return [];
  const raw = [];
  if (Array.isArray(input)) raw.push(...input);
  else if (input.to || input.cc || input.bcc || input._to || input._cc || input._bcc) {
    raw.push(...[].concat(input.to || [], input.cc || [], input.bcc || [], input._to || [], input._cc || [], input._bcc || []));
  } else raw.push(input);

  const out = [];
  for (const item of raw) {
    if (!item) continue;
    if (typeof item === 'string') {
      const m = item.match(/<([^>]+)>/);
      out.push(normalizeEmail(m ? m[1] : item));
    } else if (typeof item === 'object') {
      out.push(normalizeEmail(item.address || item.email || item.recipient));
    }
  }
  return Array.from(new Set(out.filter(Boolean)));
}

function createSuppressionStore(options = {}) {
  if (options.redis) return new RedisSuppressionStore(options.redis, options);
  if (options.mongo) return new RawMongoSuppressionStore(options.mongo, options);
  if (options.type === 'fs' || options.driver === 'fs') return new FSSuppressionStore(options);
  return new MemorySuppressionStore(options);
}

module.exports = {
  SUPPRESS_TYPES,
  normalizeEmail,
  hashEmail,
  normalizeRecipients,
  MemorySuppressionStore,
  FSSuppressionStore,
  RedisSuppressionStore,
  RawMongoSuppressionStore,
  createSuppressionStore,
};
