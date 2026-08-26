'use strict';

// src/redis/skins/fluent/chain.js

import { Buffer } from 'node:buffer';
import { calculateSlot } from '../../utils/crc16.js';

const VALUE_MISSING = Symbol('RAWNODE_CHAIN_VALUE_MISSING');

const TTL_MODES = Object.freeze({
  EX: 'EX',
  PX: 'PX',
  EXAT: 'EXAT',
  PXAT: 'PXAT',
  KEEPTTL: 'KEEPTTL',
});

const CONDITION_MODES = Object.freeze({
  NX: 'NX',
  XX: 'XX',
});

const DEFAULT_OPTIONS = Object.freeze({
  allowNull: true,
  allowUndefined: false,
  json: false,
  parseJson: false,
  observable: false,
  metrics: false,
  redact: true,
  validateClusterKeys: true,
});

export class KeyMutationChainError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = 'KeyMutationChainError';
    this.code = options.code || 'CHAIN_ERROR';
    this.key = options.key;
    this.command = options.command;
    this.option = options.option;
    this.cause = options.cause;
    this.detail = options.detail;
  }
}

function normalizeOptions(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  return {
    allowNull: opts.allowNull !== false,
    allowUndefined: opts.allowUndefined === true,
    json: opts.json === true,
    parseJson: opts.parseJson === true || opts.asJson === true || opts.json === true,
    observable: opts.observable === true,
    metrics: opts.metrics === true,
    redact: opts.redact !== false,
    observer: opts.observer,
    validateClusterKeys: opts.validateClusterKeys !== false,
  };
}

function isValidKey(key) {
  return typeof key === 'string' || Buffer.isBuffer(key) || key instanceof Uint8Array || key instanceof ArrayBuffer;
}

function asString(value) {
  if (Buffer.isBuffer(value)) return value.toString('utf8');
  if (value instanceof Uint8Array) return Buffer.from(value.buffer, value.byteOffset, value.byteLength).toString('utf8');
  return String(value);
}

function toInteger(value, code, key, option) {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n <= 0) {
    throw new KeyMutationChainError(`${option} must be a positive integer.`, {
      code,
      key,
      option,
      detail: { value },
    });
  }
  return n;
}

function safeCloneValue(value) {
  if (Buffer.isBuffer(value)) return Buffer.from(value);
  if (Array.isArray(value)) return value.slice();
  if (value && typeof value === 'object') {
    return value;
  }
  return value;
}

function redactCommand(args) {
  if (!Array.isArray(args)) return args;

  const out = args.slice();
  const command = String(out[0] || '').toUpperCase();

  if (command === 'SET' && out.length > 2) out[2] = '[redacted]';
  if (command === 'HSET') {
    for (let i = 3; i < out.length; i += 2) out[i] = '[redacted]';
  }
  if (command === 'APPEND' && out.length > 2) out[2] = '[redacted]';
  if (command === 'SETRANGE' && out.length > 3) out[3] = '[redacted]';

  return out;
}

function decodeHashResponse(raw) {
  const out = Object.create(null);
  if (!Array.isArray(raw)) return out;

  for (let i = 0; i < raw.length; i += 2) {
    out[asString(raw[i])] = raw[i + 1];
  }

  return out;
}

function flattenHash(input, key) {
  const out = [];

  if (input instanceof Map) {
    for (const [field, value] of input.entries()) {
      if (field === undefined || field === null || field === '') {
        throw new KeyMutationChainError('Hash field must be non-empty.', {
          code: 'CHAIN_INVALID_VALUE',
          key,
          command: 'HSET',
        });
      }
      out.push(field, value);
    }
    return out;
  }

  if (Array.isArray(input)) {
    if (input.length % 2 !== 0) {
      throw new KeyMutationChainError('Hash field array must contain an even number of items.', {
        code: 'CHAIN_INVALID_VALUE',
        key,
        command: 'HSET',
      });
    }
    return input.slice();
  }

  if (input && typeof input === 'object') {
    for (const [field, value] of Object.entries(input)) {
      out.push(field, value);
    }
    return out;
  }

  throw new KeyMutationChainError('hset() expects an object, Map, or flat field/value array.', {
    code: 'CHAIN_INVALID_VALUE',
    key,
    command: 'HSET',
  });
}

function nowMs() {
  return Date.now();
}

/**
 * Production-grade fluent single-key Redis API.
 *
 * Important boundary:
 * - Builds and executes key-level commands.
 * - Does not own sockets, encoders, parser, cluster routing, transactions, streams, or pub/sub.
 */
export class KeyMutationChain {
  /**
   * @param {object} client - RawNodeRedis-compatible client.
   * @param {string|Buffer|Uint8Array|ArrayBuffer} key - Redis key.
   * @param {object} [options]
   */
  constructor(client, key, options = {}) {
    this.client = client;
    this.key = key;
    this.options = normalizeOptions(options);

    this._value = VALUE_MISSING;
    this._serializer = this.options.json ? 'json' : 'raw';
    this._parse = this.options.parseJson ? 'json' : 'raw';

    this._ttl = null;
    this._condition = null;
    this._getOld = false;

    this._op = null;
    this._ifNew = false;

    this._metrics = this.options.metrics
      ? { commands: 0, successes: 0, errors: 0, validationErrors: 0 }
      : null;

    this._validateKey();
  }

  /**
   * Sets a raw value. Fast path. No serialization.
   */
  data(val) {
    this._setValue(val, 'raw');
    return this;
  }

  value(val) {
    return this.data(val);
  }

  set(val) {
    return this.data(val);
  }

  /**
   * Sets a JSON-serialized value.
   */
  json(val) {
    try {
      const out = JSON.stringify(val);
      if (out === undefined) {
        throw new TypeError('JSON.stringify returned undefined');
      }
      this._setValue(out, 'json');
      return this;
    } catch (err) {
      throw this._error('CHAIN_JSON_STRINGIFY_FAILED', 'JSON serialization failed.', {
        command: 'SET',
        cause: err,
      });
    }
  }

  /**
   * Marks GET results as JSON and optionally sets JSON value when value is provided.
   */
  asJson() {
    this._parse = 'json';
    return this;
  }

  buffer(val) {
    if (!Buffer.isBuffer(val) && !(val instanceof Uint8Array) && !(val instanceof ArrayBuffer)) {
      throw this._error('CHAIN_INVALID_VALUE', 'buffer(value) expects Buffer, Uint8Array, or ArrayBuffer.', {
        command: 'SET',
      });
    }

    if (Buffer.isBuffer(val)) this._setValue(val, 'buffer');
    else if (val instanceof ArrayBuffer) this._setValue(Buffer.from(val), 'buffer');
    else this._setValue(Buffer.from(val.buffer, val.byteOffset, val.byteLength), 'buffer');

    return this;
  }

  text(val) {
    this._setValue(String(val), 'text');
    return this;
  }

  number(val) {
    const n = Number(val);
    if (!Number.isFinite(n)) {
      throw this._error('CHAIN_INVALID_VALUE', 'number(value) expects a finite number.', {
        command: 'SET',
      });
    }
    this._setValue(String(n), 'number');
    return this;
  }

  expire(seconds) {
    return this.ex(seconds);
  }

  ex(seconds) {
    this._setTTL(TTL_MODES.EX, toInteger(seconds, 'CHAIN_INVALID_TTL', this.key, 'EX'));
    return this;
  }

  expireMs(ms) {
    return this.px(ms);
  }

  px(ms) {
    this._setTTL(TTL_MODES.PX, toInteger(ms, 'CHAIN_INVALID_TTL', this.key, 'PX'));
    return this;
  }

  expireAt(timestampSeconds) {
    return this.exAt(timestampSeconds);
  }

  exAt(timestampSeconds) {
    this._setTTL(TTL_MODES.EXAT, toInteger(timestampSeconds, 'CHAIN_INVALID_TTL', this.key, 'EXAT'));
    return this;
  }

  expireAtMs(timestampMs) {
    return this.pxAt(timestampMs);
  }

  pxAt(timestampMs) {
    this._setTTL(TTL_MODES.PXAT, toInteger(timestampMs, 'CHAIN_INVALID_TTL', this.key, 'PXAT'));
    return this;
  }

  keepTTL() {
    this._setTTL(TTL_MODES.KEEPTTL, true);
    return this;
  }

  notExists() {
    return this.nx();
  }

  nx() {
    this._setCondition(CONDITION_MODES.NX);
    return this;
  }

  /**
   * Context-aware:
   * - In SET builder context: aliases XX.
   * - Otherwise: executes Redis EXISTS key.
   */
  exists() {
    if (this._value !== VALUE_MISSING || this._ttl || this._getOld || this._condition) {
      return this.xx();
    }
    return this._executeCommand(['EXISTS', this.key], { command: 'EXISTS' });
  }

  xx() {
    this._setCondition(CONDITION_MODES.XX);
    return this;
  }

  getOld() {
    this._getOld = true;
    return this;
  }

  returnOld() {
    return this.getOld();
  }

  ifNew() {
    this._ifNew = true;
    return this;
  }

  /**
   * Compiles the pending SET or operation command without executing.
   */
  toCommand() {
    if (this._op) return this._compileOperationCommand();
    return this._compileSetCommand();
  }

  command() {
    return this.toCommand();
  }

  dryRun(options = {}) {
    return this.preview(options);
  }

  preview(options = {}) {
    const command = this.toCommand();
    const redact = options.redact ?? this.options.redact;

    return {
      key: this.key,
      slot: this.slot(),
      command: String(command[0]).toUpperCase(),
      args: redact ? redactCommand(command) : command.slice(),
      redacted: !!redact,
    };
  }

  debug() {
    return this.preview({ redact: true });
  }

  clone() {
    const next = new KeyMutationChain(this.client, this.key, this.options);

    next._value = safeCloneValue(this._value);
    next._serializer = this._serializer;
    next._parse = this._parse;
    next._ttl = this._ttl ? { ...this._ttl } : null;
    next._condition = this._condition;
    next._getOld = this._getOld;
    next._op = this._op ? { ...this._op, args: this._op.args ? this._op.args.slice() : [] } : null;
    next._ifNew = this._ifNew;

    return next;
  }

  reset() {
    this._value = VALUE_MISSING;
    this._serializer = this.options.json ? 'json' : 'raw';
    this._parse = this.options.parseJson ? 'json' : 'raw';
    this._ttl = null;
    this._condition = null;
    this._getOld = false;
    this._op = null;
    this._ifNew = false;
    return this;
  }

  /**
   * Executes compiled SET command.
   */
  async save() {
    const command = this._compileSetCommand();
    return this._executeCommand(command, { command: 'SET' });
  }

  /**
   * Generic terminator for operations like incr().expire().ifNew().exec().
   */
  async exec() {
    if (!this._op) return this.save();

    if (this._ifNew && this._ttl && this._isCounterOperation(this._op.command)) {
      return this._execCounterWithTtlIfNew();
    }

    const command = this._compileOperationCommand();
    const result = await this._executeCommand(command, { command: command[0] });

    if (this._ttl && !this._ifNew && this._isTtlApplicableAfterOperation(this._op.command)) {
      await this.applyTTL();
    }

    return result;
  }

  async get() {
    const value = await this._executeCommand(['GET', this.key], { command: 'GET' });
    if (this._parse !== 'json' || value == null) return value;

    try {
      return JSON.parse(asString(value));
    } catch (err) {
      throw this._error('CHAIN_JSON_PARSE_FAILED', 'JSON parse failed.', {
        command: 'GET',
        cause: err,
      });
    }
  }

  del() {
    return this._executeCommand(['DEL', this.key], { command: 'DEL' });
  }

  delete() {
    return this.del();
  }

  ttl() {
    return this._executeCommand(['TTL', this.key], { command: 'TTL' });
  }

  pttl() {
    return this._executeCommand(['PTTL', this.key], { command: 'PTTL' });
  }

  persist() {
    return this._executeCommand(['PERSIST', this.key], { command: 'PERSIST' });
  }

  touch() {
    return this._executeCommand(['TOUCH', this.key], { command: 'TOUCH' });
  }

  type() {
    return this._executeCommand(['TYPE', this.key], { command: 'TYPE' });
  }

  rename(newKey) {
    this._assertSameSlotIfNeeded(newKey, 'RENAME');
    return this._executeCommand(['RENAME', this.key, newKey], { command: 'RENAME' });
  }

  renameNX(newKey) {
    this._assertSameSlotIfNeeded(newKey, 'RENAMENX');
    return this._executeCommand(['RENAMENX', this.key, newKey], { command: 'RENAMENX' });
  }

  renameNx(newKey) {
    return this.renameNX(newKey);
  }

  applyTTL() {
    if (!this._ttl) {
      throw this._error('CHAIN_INVALID_TTL', 'No TTL option is configured.', {
        command: 'EXPIRE',
      });
    }

    const { mode, value } = this._ttl;

    if (mode === TTL_MODES.EX) return this._executeCommand(['EXPIRE', this.key, value], { command: 'EXPIRE' });
    if (mode === TTL_MODES.PX) return this._executeCommand(['PEXPIRE', this.key, value], { command: 'PEXPIRE' });
    if (mode === TTL_MODES.EXAT) return this._executeCommand(['EXPIREAT', this.key, value], { command: 'EXPIREAT' });
    if (mode === TTL_MODES.PXAT) return this._executeCommand(['PEXPIREAT', this.key, value], { command: 'PEXPIREAT' });

    throw this._error('CHAIN_INVALID_TTL', 'KEEPTTL cannot be applied as a standalone TTL command.', {
      command: 'EXPIRE',
      option: 'KEEPTTL',
    });
  }

  incr() {
    this._setOperation('INCR', [], { newValueWhenNew: 1 });
    return this;
  }

  incrBy(amount) {
    const n = toInteger(amount, 'CHAIN_INVALID_VALUE', this.key, 'INCRBY');
    this._setOperation('INCRBY', [n], { newValueWhenNew: n });
    return this;
  }

  incrByFloat(amount) {
    const n = Number(amount);
    if (!Number.isFinite(n)) {
      throw this._error('CHAIN_INVALID_VALUE', 'incrByFloat(amount) expects a finite number.', {
        command: 'INCRBYFLOAT',
      });
    }
    this._setOperation('INCRBYFLOAT', [String(n)], { newValueWhenNew: n });
    return this;
  }

  decr() {
    this._setOperation('DECR', [], { newValueWhenNew: -1 });
    return this;
  }

  decrBy(amount) {
    const n = toInteger(amount, 'CHAIN_INVALID_VALUE', this.key, 'DECRBY');
    this._setOperation('DECRBY', [n], { newValueWhenNew: -n });
    return this;
  }

  append(value) {
    return this._executeCommand(['APPEND', this.key, value], { command: 'APPEND' });
  }

  strlen() {
    return this._executeCommand(['STRLEN', this.key], { command: 'STRLEN' });
  }

  getRange(start, end) {
    return this._executeCommand(['GETRANGE', this.key, start, end], { command: 'GETRANGE' });
  }

  setRange(offset, value) {
    return this._executeCommand(['SETRANGE', this.key, offset, value], { command: 'SETRANGE' });
  }

  hset(fieldOrObject, value = undefined) {
    const fields = value === undefined && typeof fieldOrObject === 'object' && !Buffer.isBuffer(fieldOrObject)
      ? flattenHash(fieldOrObject, this.key)
      : [fieldOrObject, value];

    return this._executeCommand(['HSET', this.key, ...fields], { command: 'HSET' });
  }

  hget(field) {
    return this._executeCommand(['HGET', this.key, field], { command: 'HGET' });
  }

  async hgetall() {
    const raw = await this._executeCommand(['HGETALL', this.key], { command: 'HGETALL' });
    return decodeHashResponse(raw);
  }

  hdel(...fields) {
    return this._executeCommand(['HDEL', this.key, ...fields], { command: 'HDEL' });
  }

  hexists(field) {
    return this._executeCommand(['HEXISTS', this.key, field], { command: 'HEXISTS' });
  }

  hincrBy(field, amount) {
    const n = toInteger(amount, 'CHAIN_INVALID_VALUE', this.key, 'HINCRBY');
    return this._executeCommand(['HINCRBY', this.key, field, n], { command: 'HINCRBY' });
  }

  hincrByFloat(field, amount) {
    const n = Number(amount);
    if (!Number.isFinite(n)) {
      throw this._error('CHAIN_INVALID_VALUE', 'hincrByFloat(field, amount) expects a finite number.', {
        command: 'HINCRBYFLOAT',
      });
    }
    return this._executeCommand(['HINCRBYFLOAT', this.key, field, String(n)], { command: 'HINCRBYFLOAT' });
  }

  slot() {
    return calculateSlot(this.key);
  }

  slotInfo() {
    return {
      key: this.key,
      slot: this.slot(),
    };
  }

  sameSlot(otherKey) {
    return calculateSlot(this.key) === calculateSlot(otherKey);
  }

  assertSameSlot(otherKey) {
    const a = calculateSlot(this.key);
    const b = calculateSlot(otherKey);

    if (a !== b) {
      throw this._error('CHAIN_CLUSTER_CROSS_SLOT', 'Keys do not hash to the same Redis Cluster slot.', {
        detail: { expectedSlot: a, actualSlot: b, otherKey },
      });
    }

    return this;
  }

  /**
   * SET key token PX/EX ttl NX.
   *
   * This is a small lock helper, not a full distributed lock system.
   */
  lock(token, options = {}) {
    const ttl = options.px != null
      ? { mode: TTL_MODES.PX, value: toInteger(options.px, 'CHAIN_INVALID_TTL', this.key, 'PX') }
      : { mode: TTL_MODES.EX, value: toInteger(options.ex || options.seconds || 30, 'CHAIN_INVALID_TTL', this.key, 'EX') };

    const command = ['SET', this.key, token, ttl.mode, ttl.value, 'NX'];
    return this._executeCommand(command, { command: 'SET' });
  }

  /**
   * Lua-based compare-and-delete unlock.
   *
   * Does not claim full Redlock/distributed-lock guarantees.
   */
  async unlock(token) {
    if (!this.client?.scripts || typeof this.client.scripts.define !== 'function' || typeof this.client.scripts.run !== 'function') {
      throw this._error('CHAIN_CLIENT_MISSING_SEND_COMMAND', 'unlock() requires client.scripts with define() and run().', {
        command: 'UNLOCK',
      });
    }

    const name = '__rawnode_chain_unlock_if_value';
    const lua = `
if redis.call("GET", KEYS[1]) == ARGV[1] then
  return redis.call("DEL", KEYS[1])
end
return 0
`;

    this.client.scripts.define(name, lua, {
      keys: 1,
      description: 'RawNode fluent chain compare-and-delete unlock',
    });

    return this.client.scripts.run(name, 1, [this.key, token]);
  }

  /**
   * Race-aware get-or-set helper.
   *
   * Multiple callers may compute the factory concurrently. Only one SET NX wins.
   * Use app-level idempotency for expensive side effects.
   */
  async getOrSet(factory, options = {}) {
    const existing = await this.get();
    if (existing != null) return existing;

    const value = typeof factory === 'function' ? await factory() : factory;
    const setter = this.clone().reset().data(value).nx();

    if (options.json) setter.json(value);
    if (options.ex) setter.ex(options.ex);
    if (options.px) setter.px(options.px);
    if (options.keepTTL) setter.keepTTL();

    const result = await setter.save();
    if (result) return value;

    return this.get();
  }

  metrics() {
    return this._metrics
      ? { ...this._metrics }
      : { enabled: false };
  }

  _validateKey() {
    if (!isValidKey(this.key)) {
      throw this._error('CHAIN_INVALID_KEY', 'Redis key must be string, Buffer, Uint8Array, or ArrayBuffer.');
    }
  }

  _setValue(value, serializer) {
    if (value === undefined && !this.options.allowUndefined) {
      throw this._error('CHAIN_INVALID_VALUE', 'Value must not be undefined.', {
        command: 'SET',
      });
    }

    if (value === null && !this.options.allowNull) {
      throw this._error('CHAIN_INVALID_VALUE', 'Value must not be null.', {
        command: 'SET',
      });
    }

    this._value = value;
    this._serializer = serializer;
  }

  _setTTL(mode, value) {
    if (this._ttl && this._ttl.mode !== mode) {
      throw this._error('CHAIN_OPTION_CONFLICT', `${this._ttl.mode} conflicts with ${mode}.`, {
        command: 'SET',
        option: mode,
      });
    }

    this._ttl = { mode, value };
  }

  _setCondition(condition) {
    if (this._condition && this._condition !== condition) {
      throw this._error('CHAIN_OPTION_CONFLICT', `${this._condition} conflicts with ${condition}.`, {
        command: 'SET',
        option: condition,
      });
    }

    this._condition = condition;
  }

  _setOperation(command, args = [], meta = {}) {
    this._op = {
      command,
      args,
      newValueWhenNew: meta.newValueWhenNew,
    };
  }

  _compileSetCommand() {
    if (this._value === VALUE_MISSING) {
      throw this._error('CHAIN_MISSING_VALUE', '.data(value), .json(value), .text(value), .number(value), or .buffer(value) must be called before .save().', {
        command: 'SET',
      });
    }

    const args = ['SET', this.key, this._value];

    if (this._ttl) {
      if (this._ttl.mode === TTL_MODES.KEEPTTL) args.push('KEEPTTL');
      else args.push(this._ttl.mode, this._ttl.value);
    }

    if (this._condition) args.push(this._condition);
    if (this._getOld) args.push('GET');

    return args;
  }

  _compileOperationCommand() {
    if (!this._op) {
      throw this._error('CHAIN_INVALID_COMMAND', 'No operation is configured.', {
        command: 'EXEC',
      });
    }

    return [this._op.command, this.key, ...this._op.args];
  }

  _isCounterOperation(command) {
    return command === 'INCR' || command === 'INCRBY' || command === 'INCRBYFLOAT' || command === 'DECR' || command === 'DECRBY';
  }

  _isTtlApplicableAfterOperation(command) {
    return this._isCounterOperation(command);
  }

  async _execCounterWithTtlIfNew() {
    const command = this._op.command;
    const ttl = this._ttl;

    if (!this.client?.scripts || typeof this.client.scripts.define !== 'function' || typeof this.client.scripts.run !== 'function') {
      const result = await this._executeCommand(this._compileOperationCommand(), { command });
      if (Number(result) === Number(this._op.newValueWhenNew)) await this.applyTTL();
      return result;
    }

    const scriptName = '__rawnode_chain_counter_ttl_if_new';
    const lua = `
local existed = redis.call("EXISTS", KEYS[1])
local result
if ARGV[1] == "INCR" or ARGV[1] == "DECR" then
  result = redis.call(ARGV[1], KEYS[1])
else
  result = redis.call(ARGV[1], KEYS[1], ARGV[2])
end
if existed == 0 then
  if ARGV[3] == "EX" then redis.call("EXPIRE", KEYS[1], ARGV[4]) end
  if ARGV[3] == "PX" then redis.call("PEXPIRE", KEYS[1], ARGV[4]) end
  if ARGV[3] == "EXAT" then redis.call("EXPIREAT", KEYS[1], ARGV[4]) end
  if ARGV[3] == "PXAT" then redis.call("PEXPIREAT", KEYS[1], ARGV[4]) end
end
return result
`;

    this.client.scripts.define(scriptName, lua, {
      keys: 1,
      description: 'RawNode fluent chain counter + TTL-if-new',
    });

    const amount = this._op.args.length ? this._op.args[0] : '';
    return this.client.scripts.run(scriptName, 1, [this.key, command, amount, ttl.mode, ttl.value]);
  }

  async _executeCommand(command, meta = {}) {
    this._assertClient();
    const started = this.options.observable || this._metrics ? nowMs() : 0;
    const commandName = String(meta.command || command[0]).toUpperCase();

    this._emit('command', {
      command: commandName,
      argsPreview: redactCommand(command),
      slot: this._safeSlot(),
    });

    try {
      if (this._metrics) this._metrics.commands++;

      const result = await this.client.sendCommand(command);

      if (this._metrics) this._metrics.successes++;

      this._emit('success', {
        command: commandName,
        argsPreview: redactCommand(command),
        durationMs: started ? nowMs() - started : undefined,
        ok: true,
        slot: this._safeSlot(),
      });

      return result;
    } catch (err) {
      if (this._metrics) this._metrics.errors++;

      this._emit('error', {
        command: commandName,
        argsPreview: redactCommand(command),
        durationMs: started ? nowMs() - started : undefined,
        ok: false,
        errorCode: err?.code,
        slot: this._safeSlot(),
      });

      throw err;
    }
  }

  _assertClient() {
    if (!this.client || typeof this.client.sendCommand !== 'function') {
      throw this._error('CHAIN_CLIENT_MISSING_SEND_COMMAND', 'KeyMutationChain requires a client with sendCommand(args).');
    }
  }

  _assertSameSlotIfNeeded(otherKey, command) {
    if (!this.options.validateClusterKeys) return;
    try {
      this.assertSameSlot(otherKey);
    } catch (err) {
      if (err instanceof KeyMutationChainError) {
        err.command = command;
      }
      throw err;
    }
  }

  _safeSlot() {
    try {
      return this.slot();
    } catch {
      return undefined;
    }
  }

  _emit(name, payload) {
    if (!this.options.observable && !this.options.observer) return;

    const fullName = `chain:${name}`;
    const safePayload = {
      key: this.key,
      ...payload,
    };

    const observer = this.options.observer;
    if (observer && typeof observer === 'object') {
      const fn = observer[name] || observer[fullName];
      if (typeof fn === 'function') {
        try { fn(safePayload); } catch {}
      }
    } else if (typeof observer === 'function') {
      try { observer(fullName, safePayload); } catch {}
    }

    if (this.client && typeof this.client.listeners === 'function') {
      const listeners = this.client.listeners(fullName);
      for (const listener of listeners) {
        try { listener(safePayload); } catch {}
      }
    }
  }

  _error(code, message, extra = {}) {
    const err = new KeyMutationChainError(message, {
      code,
      key: this.key,
      ...extra,
    });

    if (this._metrics) this._metrics.validationErrors++;

    this._emit('validation-error', {
      command: extra.command,
      errorCode: code,
      ok: false,
      slot: this._safeSlot(),
    });

    return err;
  }
}
