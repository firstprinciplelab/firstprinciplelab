'use strict';
// src/redis/commands/methods.js
import { Buffer } from 'node:buffer';

export const SIMPLE_METHODS = Object.freeze([
  'ping','echo','info','time','dbsize','command','role',
  'append','decr','decrby','exists','expire','expireat','getdel','getex','getrange','getset','incr','incrby','incrbyfloat','mget','mset','msetnx','persist','pexpire','pexpireat','pexpiretime','psetex','pttl','setex','setnx','strlen','touch','ttl','expiretime','type','unlink',
  'hdel','hexists','hget','hgetall','hincrby','hincrbyfloat','hkeys','hlen','hmget','hrandfield','hscan','hstrlen','hvals',
  'lindex','linsert','llen','lmove','lmpop','lpop','lpos','lpush','lpushx','lrange','lrem','lset','ltrim','rpop','rpoplpush','rpush','rpushx','blmpop','blpop','brpop','brpoplpush','blmove',
  'sadd','scard','sdiff','sdiffstore','sinter','sintercard','sinterstore','sismember','smembers','smismember','smove','spop','srandmember','srem','sscan','sunion','sunionstore',
  'zadd','zcard','zcount','zdiff','zdiffstore','zincrby','zinter','zintercard','zinterstore','zlexcount','zmpop','zmscore','zpopmax','zpopmin','zrandmember','zrange','zrangebylex','zrangebyscore','zrangestore','zrank','zrem','zremrangebylex','zremrangebyrank','zremrangebyscore','zrevrange','zrevrangebylex','zrevrangebyscore','zrevrank','zscan','zscore','zunion','zunionstore','bzmpop','bzpopmax','bzpopmin',
  'xack','xadd','xautoclaim','xclaim','xdel','xgroup','xinfo','xlen','xpending','xrange','xread','xreadgroup','xrevrange','xtrim',
  'geoadd','geodist','geohash','geopos','georadius','georadiusbymember','geosearch','geosearchstore',
  'getbit','setbit','bitcount','bitfield','bitfield_ro','bitop','bitpos','pfadd','pfcount','pfmerge','scan','randomkey','keys','rename','renamenx','copy','restore','dump','object','memory','sort','sort_ro','wait','waitaof',
]);

export function commandNameForMethod(method) { return method.replace(/_ro$/, '_RO').toUpperCase(); }

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Buffer.isBuffer(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function normalizeSetOptions(options) {
  const args = [];
  if (!isPlainObject(options)) return null;
  if (options.ex != null) args.push('EX', options.ex);
  if (options.px != null) args.push('PX', options.px);
  if (options.exat != null) args.push('EXAT', options.exat);
  if (options.pxat != null) args.push('PXAT', options.pxat);
  if (options.nx) args.push('NX');
  if (options.xx) args.push('XX');
  if (options.keepttl || options.keepTtl) args.push('KEEPTTL');
  if (options.get) args.push('GET');
  return args;
}

function scanOptions(options = {}) {
  const args = [];
  if (options.match != null) args.push('MATCH', options.match);
  if (options.count != null) args.push('COUNT', options.count);
  if (options.type != null) args.push('TYPE', options.type);
  return args;
}

function cursorText(value) {
  return Buffer.isBuffer(value) ? value.toString('utf8') : String(value ?? '0');
}

async function* iterateScan(client, command, key, options = {}, pair = false) {
  let cursor = cursorText(options.cursor || '0');
  do {
    if (options.signal?.aborted) {
      const error = new Error('Redis scan iteration was aborted.');
      error.code = 'REDIS_COMMAND_ABORTED';
      throw error;
    }
    const args = key === undefined
      ? [command, cursor, ...scanOptions(options)]
      : [command, key, cursor, ...scanOptions(options)];
    const reply = await client.sendCommand(args, { signal: options.signal, timeoutMs: options.timeoutMs });
    if (!Array.isArray(reply) || reply.length < 2) return;
    cursor = cursorText(reply[0]);
    const values = Array.isArray(reply[1]) ? reply[1] : [];
    if (pair) {
      for (let index = 0; index < values.length; index += 2) {
        yield [values[index], values[index + 1]];
      }
    } else {
      for (const value of values) yield value;
    }
  } while (cursor !== '0');
}

function define(Target, name, value) {
  if (name in Target.prototype) return;
  Object.defineProperty(Target.prototype, name, { configurable: true, writable: true, value });
}

export function installCommandMethods(Target) {
  for (const method of SIMPLE_METHODS) {
    define(Target, method, function redisGeneratedCommand(...args) {
      return this.sendCommand([commandNameForMethod(method), ...args]);
    });
  }

  define(Target, 'hset', function hset(key, ...values) {
    if (values.length === 1 && isPlainObject(values[0]) || values.length === 1 && values[0] instanceof Map) {
      const flat = [];
      const entries = values[0] instanceof Map ? values[0].entries() : Object.entries(values[0]);
      for (const [field, value] of entries) flat.push(field, value);
      values = flat;
    }
    return this.sendCommand(['HSET', key, ...values]);
  });

  define(Target, 'set', function set(key, value, ...args) {
    if (args.length === 1) {
      const structured = normalizeSetOptions(args[0]);
      if (structured) args = structured;
    }
    return this.sendCommand(['SET', key, value, ...args]);
  });

  define(Target, 'get', function get(key) { return this.sendCommand(['GET', key]); });
  define(Target, 'del', function del(...keys) { return this.sendCommand(['DEL', ...keys.flat()]); });
  define(Target, 'call', function call(command, ...args) { return this.sendCommand([command, ...args]); });
  define(Target, 'commandRaw', function commandRaw(args, options = {}) { return this.sendCommand(args, options); });

  define(Target, 'scanIterator', function scanIterator(options = {}) {
    return iterateScan(this, 'SCAN', undefined, options, false);
  });
  define(Target, 'sscanIterator', function sscanIterator(key, options = {}) {
    return iterateScan(this, 'SSCAN', key, options, false);
  });
  define(Target, 'hscanIterator', function hscanIterator(key, options = {}) {
    return iterateScan(this, 'HSCAN', key, options, true);
  });
  define(Target, 'zscanIterator', function zscanIterator(key, options = {}) {
    return iterateScan(this, 'ZSCAN', key, options, true);
  });

  return Target;
}

export default installCommandMethods;
