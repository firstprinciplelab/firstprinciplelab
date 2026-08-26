'use strict';

import { EventEmitter } from 'node:events';

function text(value) { return Buffer.isBuffer(value) ? value.toString('utf8') : String(value ?? ''); }
function keyOf(value) { return Buffer.isBuffer(value) ? `b:${value.toString('base64')}` : `s:${String(value)}`; }
function fieldsToObject(raw) {
  const output = {};
  for (let index = 0; index < raw.length; index += 2) output[String(raw[index])] = raw[index + 1];
  return output;
}

/** In-memory Redis protocol subset for RawNode Cache tests and local harnesses. */
export class MemoryRedis extends EventEmitter {
  constructor(options = {}) {
    super();
    this.clock = options.clock && typeof options.clock.now === 'function' ? options.clock : Date;
    this.state = options.state || {
      data: new Map(), expires: new Map(), streams: new Map(), streamSequence: 0,
      channels: new EventEmitter(),
    };
    this.state.channels.setMaxListeners?.(10_000);
    this.status = 'ready';
    this.closed = false;
    this.commands = [];
    this.stats = { commands: 0, reads: 0, writes: 0, publishes: 0, subscriptions: 0 };
  }

  share() { return new MemoryRedis({ clock: this.clock, state: this.state }); }
  isReady() { return !this.closed; }
  isClosed() { return this.closed; }
  async connect() { this.closed = false; this.status = 'ready'; this.emit('ready'); return this; }
  _now() { return Number(this.clock.now()); }
  _purge(key) {
    const id = keyOf(key);
    const expiry = this.state.expires.get(id);
    if (expiry != null && expiry <= this._now()) { this.state.data.delete(id); this.state.expires.delete(id); }
    return id;
  }

  async sendCommand(args) {
    if (this.closed) throw Object.assign(new Error('MemoryRedis is closed.'), { code: 'CACHE_TEST_REDIS_CLOSED' });
    if (!Array.isArray(args) || !args.length) throw new TypeError('Redis command must be a non-empty array.');
    this.commands.push(args); this.stats.commands++;
    const command = String(args[0]).toUpperCase();
    if (command === 'GET') { this.stats.reads++; const id = this._purge(args[1]); return this.state.data.get(id) ?? null; }
    if (command === 'MGET') { this.stats.reads++; return args.slice(1).map((key) => this.state.data.get(this._purge(key)) ?? null); }
    if (command === 'SET') { this.stats.writes++; return this._set(args); }
    if (command === 'DEL' || command === 'UNLINK') {
      this.stats.writes++; let count = 0;
      for (const key of args.slice(1)) { const id = this._purge(key); if (this.state.data.delete(id)) count++; this.state.expires.delete(id); }
      return count;
    }
    if (command === 'INCR') { this.stats.writes++; return this._increment(args[1], 1); }
    if (command === 'INCRBY') { this.stats.writes++; return this._increment(args[1], Number(args[2])); }
    if (command === 'PEXPIRE') {
      this.stats.writes++; const id = this._purge(args[1]); if (!this.state.data.has(id)) return 0;
      this.state.expires.set(id, this._now() + Math.max(1, Number(args[2]) || 1)); return 1;
    }
    if (command === 'PTTL') {
      this.stats.reads++; const id = this._purge(args[1]);
      if (!this.state.data.has(id)) return -2; if (!this.state.expires.has(id)) return -1;
      return Math.max(0, this.state.expires.get(id) - this._now());
    }
    if (command === 'EVAL') return this._eval(args);
    if (command === 'PUBLISH') return this.publish(args[1], args[2]);
    if (command === 'XADD') return this._xadd(args);
    if (command === 'XRANGE') return this._xrange(args);
    if (command === 'XREVRANGE') return this._xrevrange(args);
    if (command === 'PING') return 'PONG';
    throw Object.assign(new Error(`Unsupported MemoryRedis command [${command}].`), { code: 'CACHE_TEST_REDIS_UNSUPPORTED', command });
  }

  _set(args) {
    const id = this._purge(args[1]); const value = args[2]; let nx = false; let xx = false; let px = null;
    for (let index = 3; index < args.length; index++) {
      const token = String(args[index]).toUpperCase();
      if (token === 'NX') nx = true; else if (token === 'XX') xx = true; else if (token === 'PX') px = Number(args[++index]);
    }
    if (nx && this.state.data.has(id)) return null;
    if (xx && !this.state.data.has(id)) return null;
    this.state.data.set(id, value);
    if (px > 0) this.state.expires.set(id, this._now() + px); else this.state.expires.delete(id);
    return 'OK';
  }

  _increment(key, amount) {
    const id = this._purge(key); const value = Number(text(this.state.data.get(id) ?? 0)) + Number(amount || 0);
    this.state.data.set(id, String(value)); return value;
  }

  async _eval(args) {
    const script = String(args[1]); const count = Number(args[2]); const keys = args.slice(3, 3 + count); const argv = args.slice(3 + count);
    if (script.includes("redis.call('SET', KEYS[1], ARGV[1], 'NX', 'PX'") && count === 2) {
      return this._set(['SET', keys[0], argv[0], 'NX', 'PX', argv[1]]) === 'OK' ? this._increment(keys[1], 1) : 0;
    }
    if (script.includes("redis.call('GET', KEYS[1]) == ARGV[1]") && script.includes("redis.call('DEL'") && count === 1) {
      return text(await this.sendCommand(['GET', keys[0]])) === text(argv[0]) ? this.sendCommand(['DEL', keys[0]]) : 0;
    }
    if (script.includes("redis.call('GET', KEYS[1]) == ARGV[1]") && script.includes("redis.call('PEXPIRE'") && count === 1) {
      return text(await this.sendCommand(['GET', keys[0]])) === text(argv[0]) ? this.sendCommand(['PEXPIRE', keys[0], argv[1]]) : 0;
    }
    if (script.includes("redis.call('INCRBY'") && count === 1) {
      const result = await this.sendCommand(['INCRBY', keys[0], argv[0]]);
      if (Number(argv[1]) > 0) await this.sendCommand(['PEXPIRE', keys[0], argv[1]]);
      return result;
    }
    if (script.includes("redis.call('INCR', key)") || (script.includes("redis.call('INCR'") && count > 1)) {
      const output = [];
      for (const key of keys) { await this.sendCommand(['SET', key, '1', 'NX']); output.push(await this.sendCommand(['INCR', key])); }
      return output;
    }
    if (script.includes('local out = {}') && script.includes("redis.call('GET', key)")) {
      const output = [];
      for (const key of keys) {
        let value = await this.sendCommand(['GET', key]);
        if (value == null) { await this.sendCommand(['SET', key, '1', 'NX']); value = await this.sendCommand(['GET', key]); }
        output.push(value ?? '1');
      }
      return output;
    }
    throw Object.assign(new Error('Unsupported MemoryRedis script.'), { code: 'CACHE_TEST_REDIS_SCRIPT_UNSUPPORTED' });
  }

  _xadd(args) {
    const stream = String(args[1]); let index = 2; let maxLength = 0;
    if (String(args[index]).toUpperCase() === 'MAXLEN') {
      index++;
      if (String(args[index]) === '~' || String(args[index]) === '=') index++;
      maxLength = Math.max(0, Number(args[index]) || 0);
      index++;
    }
    if (args[index] === '*') index++;
    const id = `${this._now()}-${++this.state.streamSequence}`;
    const entry = [id, args.slice(index)];
    const values = this.state.streams.get(stream) || []; values.push(entry);
    if (maxLength > 0 && values.length > maxLength) values.splice(0, values.length - maxLength);
    this.state.streams.set(stream, values);
    return id;
  }

  _xrange(args) {
    const stream = String(args[1]); const values = this.state.streams.get(stream) || [];
    const countIndex = args.findIndex((value) => String(value).toUpperCase() === 'COUNT');
    const count = countIndex >= 0 ? Math.max(0, Number(args[countIndex + 1]) || values.length) : values.length;
    return values.slice(-count);
  }

  _xrevrange(args) {
    const stream = String(args[1]); const values = this.state.streams.get(stream) || [];
    const countIndex = args.findIndex((value) => String(value).toUpperCase() === 'COUNT');
    const count = countIndex >= 0 ? Math.max(0, Number(args[countIndex + 1]) || values.length) : values.length;
    return values.slice(-count).reverse();
  }

  pipeline() {
    const client = this; const commands = [];
    return {
      sendCommand(args) { commands.push(args); return this; }, add(args) { commands.push(args); return this; },
      async exec() {
        const output = [];
        for (const args of commands) { try { output.push([null, await client.sendCommand(args)]); } catch (error) { output.push([error, null]); } }
        return output;
      },
    };
  }

  async publish(channel, payload) { this.stats.publishes++; this.state.channels.emit(String(channel), payload); return this.state.channels.listenerCount(String(channel)); }
  async subscribe(channel, handler) {
    const event = String(channel); this.stats.subscriptions++; this.state.channels.on(event, handler);
    return { ready: async () => true, unsubscribe: async () => { this.state.channels.off(event, handler); return true; } };
  }
  async unsubscribe(channel, handler) { this.state.channels.off(String(channel), handler); return true; }
  async quit() { this.closed = true; this.status = 'closed'; this.emit('close'); return 'OK'; }
  async close() { return this.quit(); }
  snapshot() { return { ready: this.isReady(), keys: this.state.data.size, streams: this.state.streams.size, stats: { ...this.stats } }; }
}

export default MemoryRedis;
