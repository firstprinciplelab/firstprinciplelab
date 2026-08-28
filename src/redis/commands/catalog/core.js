'use strict';

import { KEY_SPECS, commandToken } from './key-specs.js';
import { REDACTION_SPECS } from './redaction-specs.js';
import {
  COMMAND_ACCESS,
  EXECUTION_DOMAINS,
  IDEMPOTENCY,
  createCommandDefinition,
  normalizeDefinitionName,
} from './definition.js';

const definitions = new Map();

function names(values) {
  return Array.isArray(values) ? values : String(values || '').split(/\s+/).filter(Boolean);
}

function ensure(name) {
  const normalized = normalizeDefinitionName(name);
  let definition = definitions.get(normalized);
  if (!definition) {
    definition = { name: normalized, module: 'core' };
    definitions.set(normalized, definition);
  }
  return definition;
}

function assignKeySpec(values, keySpec) {
  for (const value of names(values)) {
    const definition = ensure(value);
    if (definition.keySpec) throw new Error(`Redis command ${definition.name} received more than one key specification.`);
    definition.keySpec = keySpec;
  }
}

function patch(values, input) {
  for (const value of names(values)) Object.assign(ensure(value), input);
}

function assignRedaction(values, redaction) {
  for (const value of names(values)) {
    const definition = ensure(value);
    if (definition.redaction) throw new Error(`Redis command ${definition.name} received more than one redaction specification.`);
    definition.redaction = redaction;
  }
}

const NO_KEYS = [
  'PING', 'ECHO', 'AUTH', 'HELLO', 'SELECT', 'QUIT', 'INFO', 'DBSIZE', 'TIME',
  'CLIENT', 'COMMAND', 'CONFIG', 'ACL', 'SCRIPT', 'FUNCTION', 'CLUSTER', 'SENTINEL',
  'ROLE', 'MONITOR', 'MULTI', 'EXEC', 'DISCARD', 'UNWATCH', 'READONLY', 'READWRITE',
  'ASKING', 'PUBSUB', 'PUBLISH', 'SUBSCRIBE', 'UNSUBSCRIBE', 'PSUBSCRIBE',
  'PUNSUBSCRIBE', 'SAVE', 'BGSAVE', 'BGREWRITEAOF', 'LASTSAVE', 'SHUTDOWN',
  'FLUSHALL', 'FLUSHDB', 'SWAPDB', 'WAIT', 'WAITAOF', 'REPLICAOF', 'SLAVEOF',
  'RANDOMKEY', 'KEYS', 'SCAN', 'MODULE', 'DEBUG',
];
assignKeySpec(NO_KEYS, KEY_SPECS.none());

const SINGLE_KEY = [
  'APPEND', 'BITCOUNT', 'BITFIELD', 'BITFIELD_RO', 'BITPOS', 'DECR', 'DECRBY',
  'DUMP', 'EXPIRE', 'EXPIREAT', 'EXPIRETIME', 'GET', 'GETBIT', 'GETDEL', 'GETEX',
  'GETRANGE', 'GETSET', 'INCR', 'INCRBY', 'INCRBYFLOAT', 'PERSIST', 'PEXPIRE',
  'PEXPIREAT', 'PEXPIRETIME', 'PSETEX', 'PTTL', 'RESTORE', 'SET', 'SETBIT',
  'SETEX', 'SETNX', 'SETRANGE', 'STRLEN', 'SUBSTR', 'TTL', 'TYPE',
  'HDEL', 'HEXISTS', 'HEXPIRE', 'HEXPIREAT', 'HEXPIRETIME', 'HGET', 'HGETALL',
  'HINCRBY', 'HINCRBYFLOAT', 'HKEYS', 'HLEN', 'HMGET', 'HMSET', 'HPERSIST',
  'HPEXPIRE', 'HPEXPIREAT', 'HPEXPIRETIME', 'HPTTL', 'HRANDFIELD', 'HSCAN',
  'HSET', 'HSETNX', 'HSTRLEN', 'HTTL', 'HVALS',
  'LINDEX', 'LINSERT', 'LLEN', 'LPOP', 'LPOS', 'LPUSH', 'LPUSHX', 'LRANGE',
  'LREM', 'LSET', 'LTRIM', 'RPOP', 'RPUSH', 'RPUSHX',
  'SADD', 'SCARD', 'SISMEMBER', 'SMEMBERS', 'SMISMEMBER', 'SPOP',
  'SRANDMEMBER', 'SREM', 'SSCAN',
  'ZADD', 'ZCARD', 'ZCOUNT', 'ZINCRBY', 'ZLEXCOUNT', 'ZMSCORE', 'ZPOPMAX',
  'ZPOPMIN', 'ZRANDMEMBER', 'ZRANGE', 'ZRANGEBYLEX', 'ZRANGEBYSCORE', 'ZRANK',
  'ZREM', 'ZREMRANGEBYLEX', 'ZREMRANGEBYRANK', 'ZREMRANGEBYSCORE', 'ZREVRANGE',
  'ZREVRANGEBYLEX', 'ZREVRANGEBYSCORE', 'ZREVRANK', 'ZSCAN', 'ZSCORE',
  'GEOADD', 'GEODIST', 'GEOHASH', 'GEOPOS', 'GEOSEARCH',
  'PFADD', 'XACK', 'XADD', 'XAUTOCLAIM', 'XCLAIM', 'XDEL', 'XLEN', 'XPENDING',
  'XRANGE', 'XREVRANGE', 'XSETID', 'XTRIM',
];
assignKeySpec(SINGLE_KEY, KEY_SPECS.fixed(1));

assignKeySpec(['DEL', 'UNLINK', 'EXISTS', 'MGET', 'TOUCH', 'WATCH', 'SUNION', 'SINTER', 'SDIFF', 'PFCOUNT', 'PFMERGE', 'SSUBSCRIBE', 'SUNSUBSCRIBE'], KEY_SPECS.allFrom(1));
assignKeySpec(['MSET', 'MSETNX'], KEY_SPECS.stride(1, 2));
assignKeySpec(['COPY', 'RENAME', 'RENAMENX', 'SMOVE', 'RPOPLPUSH', 'BRPOPLPUSH', 'LMOVE', 'BLMOVE', 'LCS'], KEY_SPECS.fixed(1, 2));
assignKeySpec(['EVAL', 'EVALSHA', 'EVAL_RO', 'EVALSHA_RO', 'FCALL', 'FCALL_RO'], KEY_SPECS.numKeys(2, 3));
assignKeySpec('BITOP', KEY_SPECS.allFrom(2));
assignKeySpec(['BLPOP', 'BRPOP', 'BZPOPMIN', 'BZPOPMAX'], KEY_SPECS.allFrom(1, 1));
assignKeySpec(['BLMPOP', 'BZMPOP'], KEY_SPECS.numKeys(2, 3));
assignKeySpec(['LMPOP', 'ZMPOP'], KEY_SPECS.numKeys(1, 2));
assignKeySpec(['ZUNION', 'ZINTER', 'ZDIFF', 'ZINTERCARD', 'SINTERCARD'], KEY_SPECS.numKeys(1, 2));
assignKeySpec(['ZUNIONSTORE', 'ZINTERSTORE', 'ZDIFFSTORE'], KEY_SPECS.numKeysWithPrefix([1], 2, 3));
assignKeySpec(['SUNIONSTORE', 'SINTERSTORE', 'SDIFFSTORE'], KEY_SPECS.allFrom(1));
assignKeySpec(['SORT', 'SORT_RO'], KEY_SPECS.sortStore());
assignKeySpec(['XREAD', 'XREADGROUP'], KEY_SPECS.streams());
assignKeySpec(['XGROUP', 'XINFO'], KEY_SPECS.streamSubcommand());
assignKeySpec('OBJECT', KEY_SPECS.objectSubcommand());
assignKeySpec('MEMORY', KEY_SPECS.memoryUsage());
assignKeySpec(['GEORADIUS', 'GEORADIUSBYMEMBER', 'GEORADIUS_RO', 'GEORADIUSBYMEMBER_RO'], KEY_SPECS.geoRadiusStore());
assignKeySpec(['GEOSEARCHSTORE', 'ZRANGESTORE'], KEY_SPECS.fixed(1, 2));
assignKeySpec('SPUBLISH', KEY_SPECS.fixed(1));
assignKeySpec('MIGRATE', KEY_SPECS.migrate());

const READ_ONLY = [
  'PING', 'ECHO', 'INFO', 'TIME', 'DBSIZE', 'COMMAND', 'ROLE',
  'GET', 'MGET', 'GETRANGE', 'STRLEN', 'GETBIT', 'BITCOUNT', 'BITPOS', 'BITFIELD_RO',
  'DUMP', 'EXISTS', 'TYPE', 'TTL', 'PTTL', 'EXPIRETIME', 'PEXPIRETIME',
  'HEXISTS', 'HGET', 'HGETALL', 'HKEYS', 'HLEN', 'HMGET', 'HRANDFIELD', 'HSCAN',
  'HSTRLEN', 'HPTTL', 'HTTL', 'HEXPIRETIME', 'HPEXPIRETIME', 'HVALS',
  'LINDEX', 'LLEN', 'LPOS', 'LRANGE',
  'SCARD', 'SDIFF', 'SINTER', 'SINTERCARD', 'SISMEMBER', 'SMEMBERS', 'SMISMEMBER',
  'SRANDMEMBER', 'SSCAN', 'SUNION',
  'ZCARD', 'ZCOUNT', 'ZDIFF', 'ZINTER', 'ZINTERCARD', 'ZLEXCOUNT', 'ZMSCORE',
  'ZRANDMEMBER', 'ZRANGE', 'ZRANGEBYLEX', 'ZRANGEBYSCORE', 'ZRANK', 'ZREVRANGE',
  'ZREVRANGEBYLEX', 'ZREVRANGEBYSCORE', 'ZREVRANK', 'ZSCAN', 'ZSCORE', 'ZUNION',
  'GEODIST', 'GEOHASH', 'GEOPOS', 'GEOSEARCH', 'GEORADIUS_RO', 'GEORADIUSBYMEMBER_RO',
  'PFCOUNT', 'XINFO', 'XLEN', 'XPENDING', 'XRANGE', 'XREAD', 'XREVRANGE',
  'KEYS', 'RANDOMKEY', 'SCAN', 'OBJECT', 'MEMORY', 'SORT_RO',
  'EVAL_RO', 'EVALSHA_RO', 'FCALL_RO',
];
patch(READ_ONLY, { access: COMMAND_ACCESS.READ, idempotency: IDEMPOTENCY.READ });

patch(['SORT', 'GEORADIUS', 'GEORADIUSBYMEMBER'], {
  access: (args) => args.some((value) => ['STORE', 'STOREDIST'].includes(commandToken(value)))
    ? COMMAND_ACCESS.WRITE
    : COMMAND_ACCESS.READ,
  idempotency: (args) => args.some((value) => ['STORE', 'STOREDIST'].includes(commandToken(value)))
    ? IDEMPOTENCY.IDEMPOTENT_WRITE
    : IDEMPOTENCY.READ,
});

patch(['AUTH', 'HELLO', 'SELECT', 'CLIENT', 'QUIT'], { executionDomain: EXECUTION_DOMAINS.BOOTSTRAP, access: COMMAND_ACCESS.CONNECTION });
patch(['READONLY', 'READWRITE', 'ASKING'], { executionDomain: EXECUTION_DOMAINS.CLUSTER_INTERNAL, access: COMMAND_ACCESS.CONNECTION });
patch(['WATCH', 'UNWATCH', 'MULTI', 'EXEC', 'DISCARD'], { executionDomain: EXECUTION_DOMAINS.TRANSACTION, access: COMMAND_ACCESS.CONNECTION });
patch(['SUBSCRIBE', 'UNSUBSCRIBE', 'PSUBSCRIBE', 'PUNSUBSCRIBE', 'SSUBSCRIBE', 'SUNSUBSCRIBE'], { executionDomain: EXECUTION_DOMAINS.SUBSCRIBER, access: COMMAND_ACCESS.CONNECTION });
patch('MONITOR', { executionDomain: EXECUTION_DOMAINS.MONITOR, access: COMMAND_ACCESS.CONNECTION, blocking: true });
patch(['BLPOP', 'BRPOP', 'BRPOPLPUSH', 'BLMOVE', 'BZPOPMIN', 'BZPOPMAX', 'BLMPOP', 'BZMPOP', 'WAIT', 'WAITAOF'], { executionDomain: EXECUTION_DOMAINS.BLOCKING, blocking: true });
patch(['XREAD', 'XREADGROUP'], {
  executionDomain: (args) => args.some((value) => commandToken(value) === 'BLOCK') ? EXECUTION_DOMAINS.BLOCKING : EXECUTION_DOMAINS.SHARED,
  blocking: (args) => args.some((value) => commandToken(value) === 'BLOCK'),
});

const DANGEROUS = ['FLUSHALL', 'FLUSHDB', 'SHUTDOWN', 'DEBUG', 'MODULE', 'MIGRATE', 'REPLICAOF', 'SLAVEOF', 'SWAPDB', 'ACL'];
patch(DANGEROUS, { dangerous: true, access: COMMAND_ACCESS.ADMIN, executionDomain: EXECUTION_DOMAINS.ADMIN });
patch('CONFIG', {
  dangerous: (args) => ['SET', 'REWRITE', 'RESETSTAT'].includes(commandToken(args[1])),
  access: COMMAND_ACCESS.ADMIN,
});
patch('SCRIPT', { dangerous: (args) => ['FLUSH', 'KILL'].includes(commandToken(args[1])), access: COMMAND_ACCESS.ADMIN });
patch('FUNCTION', { dangerous: (args) => ['FLUSH', 'DELETE', 'RESTORE', 'KILL'].includes(commandToken(args[1])), access: COMMAND_ACCESS.ADMIN });
patch('CLUSTER', { dangerous: (args) => ['RESET', 'FAILOVER', 'FORGET', 'MEET', 'REPLICATE', 'SETSLOT'].includes(commandToken(args[1])), access: COMMAND_ACCESS.ADMIN });

const IDEMPOTENT_WRITES = [
  'SET', 'MSET', 'DEL', 'UNLINK', 'EXPIRE', 'PEXPIRE', 'EXPIREAT', 'PEXPIREAT',
  'PERSIST', 'HSET', 'HMSET', 'HDEL', 'SADD', 'SREM', 'ZADD', 'ZREM', 'LTRIM',
  'RENAME', 'RENAMENX', 'XACK', 'XDEL', 'XTRIM', 'SCRIPT', 'FUNCTION',
];
patch(IDEMPOTENT_WRITES, { idempotency: IDEMPOTENCY.IDEMPOTENT_WRITE });

const NON_IDEMPOTENT_WRITES = [
  'INCR', 'INCRBY', 'INCRBYFLOAT', 'DECR', 'DECRBY', 'APPEND', 'LPUSH', 'RPUSH',
  'LPOP', 'RPOP', 'LINSERT', 'SPOP', 'SMOVE', 'ZINCRBY', 'XADD', 'PUBLISH',
  'SPUBLISH', 'EVAL', 'EVALSHA', 'FCALL', 'BLPOP', 'BRPOP', 'BRPOPLPUSH',
  'BLMOVE', 'BZPOPMIN', 'BZPOPMAX', 'BLMPOP', 'BZMPOP', 'LMPOP', 'ZMPOP',
];
patch(NON_IDEMPOTENT_WRITES, { idempotency: IDEMPOTENCY.NON_IDEMPOTENT_WRITE });

assignRedaction('AUTH', REDACTION_SPECS.all());
assignRedaction('HELLO', REDACTION_SPECS.helloAuth());
assignRedaction('ECHO', REDACTION_SPECS.indexes(1));
assignRedaction(['PUBLISH', 'SPUBLISH'], REDACTION_SPECS.indexes(2));
assignRedaction('SET', REDACTION_SPECS.indexes(2));
assignRedaction(['SETNX', 'GETSET', 'APPEND'], REDACTION_SPECS.indexes(2));
assignRedaction(['SETEX', 'PSETEX'], REDACTION_SPECS.indexes(3));
assignRedaction(['MSET', 'MSETNX'], REDACTION_SPECS.stride(2, 2));
assignRedaction(['HSET', 'HMSET'], REDACTION_SPECS.stride(3, 2));
assignRedaction(['HSETNX', 'HINCRBY', 'HINCRBYFLOAT'], REDACTION_SPECS.indexes(3));
assignRedaction(['LPUSH', 'LPUSHX', 'RPUSH', 'RPUSHX'], REDACTION_SPECS.from(2));
assignRedaction('LSET', REDACTION_SPECS.indexes(3));
assignRedaction('LINSERT', REDACTION_SPECS.from(3));
assignRedaction('LREM', REDACTION_SPECS.indexes(3));
assignRedaction(['SADD', 'SREM'], REDACTION_SPECS.from(2));
assignRedaction('SMOVE', REDACTION_SPECS.indexes(3));
assignRedaction('ZADD', REDACTION_SPECS.zaddMembers());
assignRedaction('ZINCRBY', REDACTION_SPECS.indexes(3));
assignRedaction('ZREM', REDACTION_SPECS.from(2));
assignRedaction('XADD', REDACTION_SPECS.xadd());
assignRedaction('GEOADD', REDACTION_SPECS.from(2));
assignRedaction('PFADD', REDACTION_SPECS.from(2));
assignRedaction('RESTORE', REDACTION_SPECS.indexes(3));
assignRedaction(['EVAL', 'EVAL_RO'], REDACTION_SPECS.evalArguments());
assignRedaction(['EVALSHA', 'EVALSHA_RO', 'FCALL', 'FCALL_RO'], REDACTION_SPECS.fcallArguments());
assignRedaction('SCRIPT', REDACTION_SPECS.script());
assignRedaction('FUNCTION', REDACTION_SPECS.functions());
assignRedaction('CONFIG', REDACTION_SPECS.indexes(3));
assignRedaction('ACL', REDACTION_SPECS.from(3));
assignRedaction('MIGRATE', REDACTION_SPECS.migrateAuth());

for (const definition of definitions.values()) {
  if (!definition.redaction) definition.redaction = REDACTION_SPECS.none();
  if (!definition.idempotency) {
    definition.idempotency = definition.access === COMMAND_ACCESS.READ ? IDEMPOTENCY.READ : IDEMPOTENCY.UNKNOWN;
  }
}

export const CORE_COMMAND_DEFINITIONS = Object.freeze(
  Array.from(definitions.values(), (definition) => createCommandDefinition(definition.name, definition))
    .sort((left, right) => left.name.localeCompare(right.name)),
);

export default CORE_COMMAND_DEFINITIONS;
