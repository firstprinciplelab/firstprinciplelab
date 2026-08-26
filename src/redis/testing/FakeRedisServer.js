'use strict';

import net from 'node:net';
import { EventEmitter } from 'node:events';
import { createHash } from 'node:crypto';
import { Buffer } from 'node:buffer';

function bulk(value) {
  if (value == null) return Buffer.from('$-1\r\n');
  const data = Buffer.isBuffer(value) ? value : Buffer.from(String(value));
  return Buffer.concat([Buffer.from(`$${data.length}\r\n`), data, Buffer.from('\r\n')]);
}

function simple(value = 'OK') { return Buffer.from(`+${value}\r\n`); }
function integer(value) { return Buffer.from(`:${Number(value) || 0}\r\n`); }
function error(value) { return Buffer.from(`-${value}\r\n`); }

function array(values) {
  const parts = [Buffer.from(`*${values.length}\r\n`)];
  for (const value of values) {
    if (value instanceof Error) parts.push(error(value.message));
    else if (typeof value === 'number') parts.push(integer(value));
    else if (Array.isArray(value)) parts.push(array(value));
    else parts.push(bulk(value));
  }
  return Buffer.concat(parts);
}

function resp3Map(entries) {
  const parts = [Buffer.from(`%${entries.length}\r\n`)];
  for (const [key, value] of entries) {
    parts.push(bulk(key));
    if (typeof value === 'number') parts.push(integer(value));
    else parts.push(bulk(value));
  }
  return Buffer.concat(parts);
}

function push(values) {
  const parts = [Buffer.from(`>${values.length}\r\n`)];
  for (const value of values) {
    if (Array.isArray(value)) parts.push(array(value));
    else parts.push(bulk(value));
  }
  return Buffer.concat(parts);
}

class RespCommandDecoder {
  constructor() { this.buffer = Buffer.alloc(0); }

  push(chunk) {
    this.buffer = this.buffer.length ? Buffer.concat([this.buffer, chunk]) : chunk;
    const commands = [];
    let offset = 0;
    while (offset < this.buffer.length) {
      const parsed = this._array(offset);
      if (!parsed) break;
      commands.push(parsed.value);
      offset = parsed.offset;
    }
    if (offset > 0) this.buffer = this.buffer.subarray(offset);
    return commands;
  }

  _line(offset) {
    const end = this.buffer.indexOf('\r\n', offset);
    if (end === -1) return null;
    return { value: this.buffer.toString('utf8', offset, end), offset: end + 2 };
  }

  _array(offset) {
    if (this.buffer[offset] !== 42) throw new Error('FakeRedisServer expects RESP array commands.');
    const countLine = this._line(offset + 1);
    if (!countLine) return null;
    const count = Number(countLine.value);
    let cursor = countLine.offset;
    const out = [];
    for (let i = 0; i < count; i++) {
      if (cursor >= this.buffer.length || this.buffer[cursor] !== 36) return null;
      const lenLine = this._line(cursor + 1);
      if (!lenLine) return null;
      const length = Number(lenLine.value);
      const end = lenLine.offset + length;
      if (end + 2 > this.buffer.length) return null;
      out.push(this.buffer.subarray(lenLine.offset, end));
      cursor = end + 2;
    }
    return { value: out, offset: cursor };
  }
}

function text(value) { return Buffer.isBuffer(value) ? value.toString('utf8') : String(value); }

function globMatches(pattern, value) {
  const escaped = String(pattern).replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
  try { return new RegExp(`^${escaped}$`).test(String(value)); }
  catch { return String(pattern) === String(value); }
}

export class FakeRedisServer extends EventEmitter {
  constructor(options = {}) {
    super();
    this.options = options;
    this.server = null;
    this.host = options.host || '127.0.0.1';
    this.port = 0;
    this.connections = new Set();
    this.connectionStates = new Map();
    this.store = new Map();
    this.hashes = new Map();
    this.expiresAt = new Map();
    this.commands = [];
    this.handlers = new Map();
    this.delay = new Map();
    this._connectionId = 0;
  }

  onCommand(name, handler) {
    this.handlers.set(String(name).toUpperCase(), handler);
    return this;
  }

  delayCommand(name, ms) {
    this.delay.set(String(name).toUpperCase(), Math.max(0, Number(ms) || 0));
    return this;
  }

  async listen(port = 0, host = this.host) {
    if (this.server) return this.address();
    this.server = net.createServer((socket) => this._accept(socket));
    await new Promise((resolve, reject) => {
      const onError = (err) => { this.server.off('listening', onListen); reject(err); };
      const onListen = () => { this.server.off('error', onError); resolve(); };
      this.server.once('error', onError);
      this.server.once('listening', onListen);
      this.server.listen(port, host);
    });
    const address = this.server.address();
    this.host = address.address;
    this.port = address.port;
    return this.address();
  }

  address() { return { host: this.host, port: this.port }; }

  async close() {
    for (const socket of this.connections) socket.destroy();
    this.connections.clear();
    this.connectionStates.clear();
    if (!this.server) return;
    const server = this.server;
    this.server = null;
    await new Promise((resolve) => server.close(() => resolve()));
  }

  broadcastPush(values) {
    const frame = push(values);
    for (const socket of this.connections) socket.write(frame);
  }

  _accept(socket) {
    const decoder = new RespCommandDecoder();
    const state = {
      id: ++this._connectionId,
      multi: false,
      queue: [],
      replyOff: false,
      protocol: 2,
      channels: new Set(),
      patterns: new Set(),
      sharded: new Set(),
      tail: Promise.resolve(),
    };
    this.connections.add(socket);
    this.connectionStates.set(socket, state);
    socket.on('error', (error) => {
      this.emit('socket:error', { error, connectionId: state.id });
    });
    socket.on('close', () => {
      this.connections.delete(socket);
      this.connectionStates.delete(socket);
    });
    socket.on('data', (chunk) => {
      let commands;
      try { commands = decoder.push(chunk); }
      catch (err) { socket.write(error(`ERR ${err.message}`)); return; }
      for (const args of commands) {
        state.tail = state.tail.then(() => this._dispatch(socket, state, args)).catch((err) => {
          if (!socket.destroyed) socket.write(error(`ERR ${err?.message || err}`));
        });
      }
    });
  }

  async _dispatch(socket, state, args) {
    const command = text(args[0]).toUpperCase();
    const record = { connectionId: state.id, command, args: args.map((v) => Buffer.from(v)), at: Date.now() };
    this.commands.push(record);
    this.emit('command', record, socket);

    const delayMs = this.delay.get(command) || 0;
    if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));

    const custom = this.handlers.get(command);
    if (custom) {
      const result = await custom({ args, command, socket, state, server: this });
      if (result !== undefined && !state.replyOff && !socket.destroyed) socket.write(this._encode(result));
      return;
    }

    if (state.multi && !['EXEC', 'DISCARD', 'MULTI', 'WATCH', 'UNWATCH'].includes(command)) {
      state.queue.push(args);
      if (!state.replyOff) socket.write(simple('QUEUED'));
      return;
    }

    let response;
    switch (command) {
      case 'PING': response = args[1] ? bulk(args[1]) : simple('PONG'); break;
      case 'ECHO': response = bulk(args[1] || ''); break;
      case 'AUTH': response = simple('OK'); break;
      case 'SELECT': response = simple('OK'); break;
      case 'READONLY':
      case 'READWRITE':
      case 'ASKING':
      case 'WATCH':
      case 'UNWATCH': response = simple('OK'); break;
      case 'HELLO':
        state.protocol = Number(text(args[1])) === 3 ? 3 : 2;
        response = resp3Map([
          ['server', 'redis'], ['version', '7.2.0'], ['proto', 3], ['id', state.id],
          ['mode', 'standalone'], ['role', 'master'], ['modules', ''],
        ]);
        break;
      case 'CLIENT': {
        const sub = text(args[1]).toUpperCase();
        if (sub === 'REPLY' && text(args[2]).toUpperCase() === 'OFF') {
          state.replyOff = true;
          return;
        }
        response = simple('OK');
        break;
      }
      case 'SUBSCRIBE': {
        for (const rawChannel of args.slice(1)) {
          const channel = text(rawChannel);
          state.channels.add(channel);
          this._sendPubSubFrame(socket, state, ['subscribe', rawChannel, state.channels.size + state.patterns.size + state.sharded.size]);
        }
        return;
      }
      case 'UNSUBSCRIBE': {
        const targets = args.length > 1 ? args.slice(1).map(text) : Array.from(state.channels);
        for (const channel of targets) {
          state.channels.delete(channel);
          this._sendPubSubFrame(socket, state, ['unsubscribe', channel, state.channels.size + state.patterns.size + state.sharded.size]);
        }
        return;
      }
      case 'PSUBSCRIBE': {
        for (const rawPattern of args.slice(1)) {
          const pattern = text(rawPattern);
          state.patterns.add(pattern);
          this._sendPubSubFrame(socket, state, ['psubscribe', rawPattern, state.channels.size + state.patterns.size + state.sharded.size]);
        }
        return;
      }
      case 'PUNSUBSCRIBE': {
        const targets = args.length > 1 ? args.slice(1).map(text) : Array.from(state.patterns);
        for (const pattern of targets) {
          state.patterns.delete(pattern);
          this._sendPubSubFrame(socket, state, ['punsubscribe', pattern, state.channels.size + state.patterns.size + state.sharded.size]);
        }
        return;
      }
      case 'SSUBSCRIBE': {
        for (const rawChannel of args.slice(1)) {
          const channel = text(rawChannel);
          state.sharded.add(channel);
          this._sendPubSubFrame(socket, state, ['ssubscribe', rawChannel, state.channels.size + state.patterns.size + state.sharded.size]);
        }
        return;
      }
      case 'SUNSUBSCRIBE': {
        const targets = args.length > 1 ? args.slice(1).map(text) : Array.from(state.sharded);
        for (const channel of targets) {
          state.sharded.delete(channel);
          this._sendPubSubFrame(socket, state, ['sunsubscribe', channel, state.channels.size + state.patterns.size + state.sharded.size]);
        }
        return;
      }
      case 'PUBLISH': {
        const channel = text(args[1]);
        const payload = args[2] || Buffer.alloc(0);
        response = integer(this._publish(channel, payload, false));
        break;
      }
      case 'SPUBLISH': {
        const channel = text(args[1]);
        const payload = args[2] || Buffer.alloc(0);
        response = integer(this._publish(channel, payload, true));
        break;
      }
      case 'SET': response = this._set(args); break;
      case 'GET': response = bulk(this._get(text(args[1]))); break;
      case 'DEL':
      case 'UNLINK': {
        let count = 0;
        for (const key of args.slice(1)) if (this._delete(text(key))) count++;
        response = integer(count);
        break;
      }
      case 'EXISTS': {
        let count = 0;
        for (const key of args.slice(1)) if (this._exists(text(key))) count++;
        response = integer(count);
        break;
      }
      case 'EXPIRE': response = integer(this._expire(text(args[1]), Number(text(args[2])) * 1000)); break;
      case 'PEXPIRE': response = integer(this._expire(text(args[1]), Number(text(args[2])))); break;
      case 'PERSIST': {
        const key = text(args[1]);
        const existed = this.expiresAt.delete(key);
        response = integer(existed ? 1 : 0);
        break;
      }
      case 'TTL': response = integer(this._ttl(text(args[1]), 1000)); break;
      case 'PTTL': response = integer(this._ttl(text(args[1]), 1)); break;
      case 'TYPE': response = simple(this._type(text(args[1]))); break;
      case 'INCR':
      case 'DECR':
      case 'INCRBY':
      case 'DECRBY': {
        const key = text(args[1]);
        const direction = command.startsWith('DECR') ? -1 : 1;
        const amount = args[2] == null ? 1 : Number(text(args[2]));
        const value = Number(text(this._get(key) || '0')) + direction * amount;
        this.store.set(key, Buffer.from(String(value)));
        this.expiresAt.delete(key);
        response = integer(value);
        break;
      }
      case 'MGET': response = array(args.slice(1).map((key) => this._get(text(key)))); break;
      case 'MSET': {
        for (let i = 1; i + 1 < args.length; i += 2) {
          const key = text(args[i]);
          this.store.set(key, Buffer.from(args[i + 1]));
          this.expiresAt.delete(key);
        }
        response = simple('OK');
        break;
      }
      case 'HSET': response = integer(this._hset(args)); break;
      case 'HGET': response = bulk(this._hash(text(args[1]), false)?.get(text(args[2])) ?? null); break;
      case 'HEXISTS': response = integer(this._hash(text(args[1]), false)?.has(text(args[2])) ? 1 : 0); break;
      case 'HDEL': {
        const hash = this._hash(text(args[1]), false);
        let count = 0;
        if (hash) for (const field of args.slice(2)) if (hash.delete(text(field))) count++;
        response = integer(count);
        break;
      }
      case 'HLEN': response = integer(this._hash(text(args[1]), false)?.size || 0); break;
      case 'HKEYS': response = array(Array.from(this._hash(text(args[1]), false)?.keys() || [])); break;
      case 'HVALS': response = array(Array.from(this._hash(text(args[1]), false)?.values() || [])); break;
      case 'HMGET': {
        const hash = this._hash(text(args[1]), false);
        response = array(args.slice(2).map((field) => hash?.get(text(field)) ?? null));
        break;
      }
      case 'HGETALL': {
        const values = [];
        for (const [field, value] of this._hash(text(args[1]), false) || []) values.push(field, value);
        response = array(values);
        break;
      }
      case 'SCAN': response = this._scan(args); break;
      case 'HSCAN': response = this._hscan(args); break;
      case 'MULTI': state.multi = true; state.queue = []; response = simple('OK'); break;
      case 'DISCARD': state.multi = false; state.queue = []; response = simple('OK'); break;
      case 'EXEC': {
        const queued = state.queue;
        state.multi = false;
        state.queue = [];
        const values = [];
        for (const queuedArgs of queued) values.push(await this._executeValue(queuedArgs));
        response = array(values);
        break;
      }
      case 'SCRIPT': {
        const sub = text(args[1]).toUpperCase();
        if (sub === 'LOAD') response = bulk(createHash('sha1').update(args[2] || '').digest('hex'));
        else if (sub === 'EXISTS') response = array(args.slice(2).map(() => 1));
        else response = simple('OK');
        break;
      }
      case 'EVAL':
      case 'EVALSHA': response = integer(1); break;
      case 'FUNCTION': response = simple('OK'); break;
      case 'FCALL':
      case 'FCALL_RO': response = integer(1); break;
      case 'ROLE': response = array(['master', 0, []]); break;
      case 'INFO': response = bulk('# Server\r\nredis_version:7.2.0\r\n'); break;
      case 'QUIT':
        if (!state.replyOff) socket.write(simple('OK'));
        socket.end();
        return;
      default: response = error(`ERR unknown command '${command.toLowerCase()}'`); break;
    }

    if (!state.replyOff && !socket.destroyed) socket.write(response);
  }

  _sendPubSubFrame(socket, state, values) {
    if (socket.destroyed || state.replyOff) return;
    socket.write(state.protocol === 3 ? push(values) : array(values));
  }

  _publish(channel, payload, sharded = false) {
    let recipients = 0;
    for (const [socket, state] of this.connectionStates) {
      if (socket.destroyed) continue;
      let delivered = false;
      if (sharded) {
        if (state.sharded.has(channel)) {
          this._sendPubSubFrame(socket, state, ['smessage', channel, payload]);
          delivered = true;
        }
      } else {
        if (state.channels.has(channel)) {
          this._sendPubSubFrame(socket, state, ['message', channel, payload]);
          delivered = true;
        }
        for (const pattern of state.patterns) {
          if (!globMatches(pattern, channel)) continue;
          this._sendPubSubFrame(socket, state, ['pmessage', pattern, channel, payload]);
          delivered = true;
        }
      }
      if (delivered) recipients++;
    }
    return recipients;
  }

  async _executeValue(args) {
    const command = text(args[0]).toUpperCase();
    if (command === 'GET') return this._get(text(args[1]));
    if (command === 'SET') {
      const encoded = this._set(args);
      return encoded?.[0] === 43 ? 'OK' : (encoded?.[0] === 36 ? null : 'OK');
    }
    if (command === 'DEL' || command === 'UNLINK') return this._delete(text(args[1])) ? 1 : 0;
    if (command === 'INCR') {
      const key = text(args[1]);
      const value = Number(text(this._get(key) || '0')) + 1;
      this.store.set(key, Buffer.from(String(value)));
      return value;
    }
    if (command === 'HSET') return this._hset(args);
    if (command === 'HGET') return this._hash(text(args[1]), false)?.get(text(args[2])) ?? null;
    return 'OK';
  }

  _set(args) {
    const key = text(args[1]);
    const previous = this._get(key);
    let nx = false;
    let xx = false;
    let returnPrevious = false;
    let keepTtl = false;
    let expiresAt = null;

    for (let index = 3; index < args.length; index++) {
      const option = text(args[index]).toUpperCase();
      if (option === 'NX') nx = true;
      else if (option === 'XX') xx = true;
      else if (option === 'GET') returnPrevious = true;
      else if (option === 'KEEPTTL') keepTtl = true;
      else if (['EX', 'PX', 'EXAT', 'PXAT'].includes(option) && args[index + 1] != null) {
        const amount = Number(text(args[++index]));
        if (option === 'EX') expiresAt = Date.now() + amount * 1000;
        else if (option === 'PX') expiresAt = Date.now() + amount;
        else if (option === 'EXAT') expiresAt = amount * 1000;
        else expiresAt = amount;
      }
    }

    const exists = previous != null;
    if (nx && exists || xx && !exists) return bulk(null);
    this.store.set(key, Buffer.from(args[2] || ''));
    this.hashes.delete(key);
    if (expiresAt != null) this.expiresAt.set(key, expiresAt);
    else if (!keepTtl) this.expiresAt.delete(key);
    return returnPrevious ? bulk(previous) : simple('OK');
  }

  _get(key) {
    if (this._isExpired(key)) return null;
    return this.store.get(key) ?? null;
  }

  _exists(key) {
    if (this._isExpired(key)) return false;
    return this.store.has(key) || this.hashes.has(key);
  }

  _delete(key) {
    this.expiresAt.delete(key);
    const value = this.store.delete(key);
    const hash = this.hashes.delete(key);
    return value || hash;
  }

  _isExpired(key) {
    const expires = this.expiresAt.get(key);
    if (!expires || expires > Date.now()) return false;
    this.expiresAt.delete(key);
    this.store.delete(key);
    this.hashes.delete(key);
    return true;
  }

  _expire(key, durationMs) {
    if (!this._exists(key)) return 0;
    if (!Number.isFinite(durationMs) || durationMs <= 0) {
      this._delete(key);
      return 1;
    }
    this.expiresAt.set(key, Date.now() + durationMs);
    return 1;
  }

  _ttl(key, divisor) {
    if (!this._exists(key)) return -2;
    const expires = this.expiresAt.get(key);
    if (!expires) return -1;
    return Math.max(0, Math.floor((expires - Date.now()) / divisor));
  }

  _type(key) {
    if (!this._exists(key)) return 'none';
    if (this.hashes.has(key)) return 'hash';
    return 'string';
  }

  _hash(key, create = true) {
    if (this._isExpired(key)) return create ? this._hash(key, true) : null;
    let hash = this.hashes.get(key);
    if (!hash && create) {
      hash = new Map();
      this.hashes.set(key, hash);
      this.store.delete(key);
    }
    return hash || null;
  }

  _hset(args) {
    const hash = this._hash(text(args[1]), true);
    let added = 0;
    for (let index = 2; index + 1 < args.length; index += 2) {
      const field = text(args[index]);
      if (!hash.has(field)) added++;
      hash.set(field, Buffer.from(args[index + 1] || ''));
    }
    return added;
  }

  _scan(args) {
    let pattern = null;
    for (let index = 2; index < args.length; index++) {
      if (text(args[index]).toUpperCase() === 'MATCH' && args[index + 1] != null) pattern = text(args[++index]);
    }
    const keys = new Set([...this.store.keys(), ...this.hashes.keys()]);
    const values = Array.from(keys).filter((key) => !this._isExpired(key) && (!pattern || globMatches(pattern, key)));
    return array(['0', values]);
  }

  _hscan(args) {
    const hash = this._hash(text(args[1]), false);
    let pattern = null;
    for (let index = 3; index < args.length; index++) {
      if (text(args[index]).toUpperCase() === 'MATCH' && args[index + 1] != null) pattern = text(args[++index]);
    }
    const values = [];
    for (const [field, value] of hash || []) if (!pattern || globMatches(pattern, field)) values.push(field, value);
    return array(['0', values]);
  }

  _encode(result) {
    if (Buffer.isBuffer(result)) return result;
    if (result instanceof Error) return error(result.message);
    if (Array.isArray(result)) return array(result);
    if (typeof result === 'number') return integer(result);
    if (result == null) return bulk(null);
    return bulk(result);
  }
}

export { bulk as encodeBulk, simple as encodeSimple, integer as encodeInteger, error as encodeError, array as encodeArray, push as encodePush };
export default FakeRedisServer;
