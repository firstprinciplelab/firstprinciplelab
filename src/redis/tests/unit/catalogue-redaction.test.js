'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import { redactRedisCommand } from '../../security/redaction.js';

test('unknown commands fail closed instead of exposing argument values', () => {
  assert.deepEqual(
    redactRedisCommand(['CUSTOM.MODULE', 'tenant:42', 'private-value', Buffer.from('binary-secret')]),
    ['CUSTOM.MODULE', '[redacted]', '[redacted]', '[redacted]'],
  );
});

test('catalogue redaction preserves routing keys and syntax while hiding values', () => {
  assert.deepEqual(
    redactRedisCommand(['SET', 'session:{42}', 'private', 'EX', 60, 'NX']),
    ['SET', 'session:{42}', '[redacted]', 'EX', 60, 'NX'],
  );
  assert.deepEqual(
    redactRedisCommand(['SETEX', 'session:{42}', 60, 'private']),
    ['SETEX', 'session:{42}', 60, '[redacted]'],
  );
  assert.deepEqual(
    redactRedisCommand(['JSON.MSET', 'doc:1', '$.secret', 'one', 'doc:2', '$.secret', 'two']),
    ['JSON.MSET', 'doc:1', '$.secret', '[redacted]', 'doc:2', '$.secret', '[redacted]'],
  );
  assert.deepEqual(
    redactRedisCommand(['TS.MADD', 'series:1', '*', 1, 'series:2', '*', 2]),
    ['TS.MADD', 'series:1', '*', '[redacted]', 'series:2', '*', '[redacted]'],
  );
});

test('complex command grammars redact scripts, function libraries, stream values, and credentials', () => {
  assert.deepEqual(
    redactRedisCommand(['XADD', 'events', 'MAXLEN', '~', 1000, 'LIMIT', 25, '*', 'type', 'private']),
    ['XADD', 'events', 'MAXLEN', '~', 1000, 'LIMIT', 25, '*', 'type', '[redacted]'],
  );
  assert.deepEqual(
    redactRedisCommand(['EVAL', 'return ARGV[1]', 1, 'key:{a}', 'secret']),
    ['EVAL', '[lua]', 1, 'key:{a}', '[redacted]'],
  );
  assert.deepEqual(
    redactRedisCommand(['FUNCTION', 'LOAD', 'REPLACE', '#!lua name=private']),
    ['FUNCTION', 'LOAD', 'REPLACE', '[redacted]'],
  );
  assert.deepEqual(
    redactRedisCommand(['HELLO', 3, 'AUTH', 'service', 'password', 'SETNAME', 'api']),
    ['HELLO', 3, 'AUTH', '[redacted]', '[redacted]', 'SETNAME', 'api'],
  );
});
