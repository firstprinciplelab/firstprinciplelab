'use strict';

const { createReadStream, createWriteStream } = require('node:fs');
const { readFile } = require('node:fs/promises');
const { once } = require('node:events');
const { validateEmail } = require('../support');

class MailSuppressionOperations {
  constructor(store = null) { this.store = store; }
  setStore(store) { this.store = store; return this; }
  _require() { if (!this.store) throw new Error('Mail suppression store is not configured.'); return this.store; }
  async add(email, reason = 'unsubscribed', metadata = {}) { assertEmail(email); const store = this._require(); return store.add ? store.add(email, reason, metadata) : store.set?.(email, { reason, ...metadata }); }
  async remove(email, metadata = {}) { assertEmail(email); const store = this._require(); return store.remove?.(email, metadata); }
  async check(email) { assertEmail(email); const store = this._require(); if (store.get) return { suppressed: !!(await store.get(email)), record: await store.get(email) }; if (store.check) return store.check([email]); return { suppressed: false, record: null }; }
  async list(options = {}) { const store = this._require(); const records = await store.list?.(options) || []; return Array.isArray(records) ? records : Array.from(records || []); }
  async import(file, options = {}) {
    const text = await readFile(file, 'utf8');
    const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    const results = { imported: 0, skipped: 0, failed: [] };
    for (let index = 0; index < lines.length; index += 1) {
      let value;
      try { value = options.format === 'jsonl' || lines[index].startsWith('{') ? JSON.parse(lines[index]) : parseCsvLine(lines[index], index === 0 && options.header !== false); }
      catch (error) { results.failed.push({ line: index + 1, error: error.message }); continue; }
      if (!value) { results.skipped += 1; continue; }
      const email = typeof value === 'string' ? value : value.email;
      if (!validateEmail(email)) { results.failed.push({ line: index + 1, error: 'invalid email' }); continue; }
      await this.add(email, value.reason || options.reason || 'unsubscribed', value.metadata || {});
      results.imported += 1;
    }
    return results;
  }
  async export(file, options = {}) {
    const records = await this.list(options);
    const stream = createWriteStream(file, { flags: 'w', mode: 0o600 });
    for (const record of records) {
      const line = options.format === 'csv'
        ? `${csv(record.email)},${csv(record.reason || '')},${csv(record.ts || record.createdAt || '')}\n`
        : `${JSON.stringify(record)}\n`;
      if (!stream.write(line)) await once(stream, 'drain');
    }
    stream.end(); await once(stream, 'finish');
    return { ok: true, file, count: records.length, format: options.format || 'jsonl' };
  }
}

function assertEmail(email) { if (!validateEmail(email)) throw new TypeError(`Invalid email address: ${email}`); }
function csv(value) { const text = String(value ?? ''); return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text; }
function parseCsvLine(line, header) { if (header && /^email\s*,/i.test(line)) return null; const parts = line.split(',').map((part) => part.trim().replace(/^"|"$/g, '')); return { email: parts[0], reason: parts[1] || 'unsubscribed' }; }

module.exports = MailSuppressionOperations;
module.exports.MailSuppressionOperations = MailSuppressionOperations;
