'use strict';

// src/session/invalidation-durable.js
// Redis Streams replay transport for invalidations missed during Pub/Sub outages.

import { randomUUID } from 'node:crypto';

function method(client, ...names) { for (const name of names) if (typeof client?.[name] === 'function') return client[name].bind(client); return null; }

export class RedisStreamInvalidationTransport {
  constructor(clientOrOptions = {}, maybeOptions = {}) {
    const options = clientOrOptions?.client ? clientOrOptions : { ...maybeOptions, client: clientOrOptions };
    if (!options.client) throw new TypeError('RedisStreamInvalidationTransport requires a Redis client.');
    this.client = options.client;
    this.stream = options.stream || 'rawnode:sessions:invalidation:stream';
    this.group = options.group || 'rawnode-session';
    this.consumer = options.consumer || `${process.pid}-${randomUUID()}`;
    this.maxLength = Math.max(100, Number(options.maxLength) || 100_000);
    this.batchSize = Math.max(1, Number(options.batchSize) || 100);
    this.blockMs = Math.max(0, Number(options.blockMs) || 5_000);
    this.pollErrorDelayMs = Math.max(10, Number(options.pollErrorDelayMs) || 250);
    this.ownsClient = options.owned === true;
    this.running = false;
    this._controller = null;
    this._loop = null;
    this._stats = { published: 0, read: 0, acked: 0, errors: 0, createdAt: Date.now() };
  }

  async ensureGroup() {
    const xgroup = method(this.client, 'xgroup', 'xGroup');
    if (!xgroup) throw new TypeError('Redis client does not expose XGROUP.');
    try { await xgroup('CREATE', this.stream, this.group, '0', 'MKSTREAM'); }
    catch (error) { if (!/BUSYGROUP/i.test(error?.message || '')) throw error; }
  }

  async publish(message) {
    const xadd = method(this.client, 'xadd', 'xAdd');
    if (!xadd) throw new TypeError('Redis client does not expose XADD.');
    const id = await xadd(this.stream, 'MAXLEN', '~', this.maxLength, '*', 'message', String(message), 'createdAt', String(Date.now()));
    this._stats.published++;
    return { id, persisted: true };
  }

  async start(handler) {
    if (this.running) return this;
    await this.ensureGroup();
    this.running = true;
    this._controller = new AbortController();
    this._loop = this._consume(handler, this._controller.signal);
    return this;
  }

  async _consume(handler, signal) {
    const read = method(this.client, 'xreadgroup', 'xReadGroup');
    const ack = method(this.client, 'xack', 'xAck');
    if (!read) throw new TypeError('Redis client does not expose XREADGROUP.');
    while (!signal.aborted) {
      try {
        const result = await read('GROUP', this.group, this.consumer, 'COUNT', this.batchSize, 'BLOCK', this.blockMs, 'STREAMS', this.stream, '>');
        const messages = normalize(result);
        this._stats.read += messages.length;
        for (const item of messages) {
          await handler(item.message);
          if (ack) { this._stats.acked += Number(await ack(this.stream, this.group, item.id)) || 0; }
        }
      } catch (error) {
        if (signal.aborted) break;
        this._stats.errors++;
        await sleep(this.pollErrorDelayMs, signal).catch(() => {});
      }
    }
  }

  async stop() { if (!this.running) return; this.running = false; this._controller?.abort(); await this._loop?.catch(() => {}); this._controller = null; this._loop = null; }
  async close() { await this.stop(); if (this.ownsClient) await (this.client.quit?.() || this.client.close?.()); }
  stats() { return { ...this._stats, running: this.running, stream: this.stream, group: this.group, consumer: this.consumer, uptimeMs: Date.now() - this._stats.createdAt }; }
}

function normalize(result) {
  if (!Array.isArray(result)) return [];
  const output = [];
  for (const stream of result) {
    const entries = Array.isArray(stream) ? stream[1] : stream?.messages || [];
    for (const entry of entries || []) {
      const id = Array.isArray(entry) ? entry[0] : entry.id;
      const raw = Array.isArray(entry) ? entry[1] : entry.message || entry.fields;
      const fields = {};
      if (Array.isArray(raw)) for (let i = 0; i < raw.length; i += 2) fields[String(raw[i])] = raw[i + 1];
      else Object.assign(fields, raw || {});
      output.push({ id, message: Buffer.isBuffer(fields.message) ? fields.message.toString('utf8') : String(fields.message || '') });
    }
  }
  return output;
}
function sleep(ms, signal) { return new Promise((resolve, reject) => { const timer = setTimeout(resolve, ms); timer.unref?.(); signal?.addEventListener?.('abort', () => { clearTimeout(timer); reject(new Error('Aborted')); }, { once: true }); }); }
export default RedisStreamInvalidationTransport;
