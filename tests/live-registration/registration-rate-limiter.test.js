'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { RegistrationRateLimiter } from '../../app/Services/Auth/RegistrationRateLimiter.js';

test('local registration limiter rejects attempts beyond the configured budget', async () => {
  const limiter = new RegistrationRateLimiter({
    redis: null,
    limit: 2,
    windowMs: 60_000,
    prefix: `test:registration:${Date.now()}:`,
  });
  const subject = `local-${Date.now()}-${Math.random()}`;
  await limiter.consume(subject);
  await limiter.consume(subject);
  await assert.rejects(
    () => limiter.consume(subject),
    (error) => error.code === 'REGISTRATION_RATE_LIMITED' && error.status === 429,
  );
});

test('Redis rate-limit rejection is not downgraded to the local fallback', async () => {
  let count = 0;
  const redis = {
    async sendCommand(command) {
      if (command[0] === 'INCR') return ++count;
      if (command[0] === 'PEXPIRE') return 1;
      if (command[0] === 'PTTL') return 30_000;
      return null;
    },
  };
  const limiter = new RegistrationRateLimiter({ redis, limit: 1, windowMs: 60_000, prefix: 'test:redis:' });
  await limiter.consume('redis-subject');
  await assert.rejects(
    () => limiter.consume('redis-subject'),
    (error) => error.code === 'REGISTRATION_RATE_LIMITED' && error.retryAfterMs === 30_000,
  );
});
