'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { AuthCrypto, RememberTokenRepository, TokenRepository } from '../index.js';

const hasher = () => new AuthCrypto({ secret: '0123456789abcdef0123456789abcdef' });

test('remember token rotation replaces the validator while preserving the legacy cookie format', async () => {
  const repository = new RememberTokenRepository({ hasher: hasher(), rotate: true, reuseDetection: true });
  try {
    const issued = await repository.create({ id: '1' });
    assert.match(issued.token, /^[^|]+\|[^|]+$/);
    const consumed = await repository.consumeAndRotate(issued.token);
    assert.equal(consumed.userId, '1');
    assert.notEqual(consumed.replacement.token, issued.token);
    assert.equal(consumed.replacement.selector, issued.selector);
    const next = await repository.consumeAndRotate(consumed.replacement.token);
    assert.equal(next.userId, '1');
  } finally { await repository.close(); }
});

test('concurrent remember-token replay has one winner and revokes the family', async () => {
  const repository = new RememberTokenRepository({ hasher: hasher(), rotate: true, reuseDetection: true });
  try {
    const issued = await repository.create({ id: '1' });
    const results = await Promise.all(Array.from({ length: 25 }, () => repository.consumeAndRotate(issued.token)));
    assert.equal(results.filter(Boolean).length, 1);
    assert.ok(repository.snapshot().stats.reused >= 1);
    const active = await repository.listForUser('1');
    assert.equal(active.length, 0);
  } finally { await repository.close(); }
});

test('refresh-token rotation detects reuse and preserves tokenId|secret compatibility', async () => {
  const repository = new TokenRepository({ hasher: hasher(), reuseDetection: true });
  try {
    const issued = await repository.createRefreshToken({ id: '1' }, { ttl: '1h' });
    assert.match(issued.token, /^[^|]+\|[^|]+$/);
    const rotated = await repository.rotateRefreshToken(issued.token);
    assert.equal(rotated.ok, true);
    assert.equal(rotated.replacement.tokenId, issued.tokenId);
    const replay = await repository.rotateRefreshToken(issued.token);
    assert.equal(replay.ok, false);
    assert.equal(replay.reason, 'reused');
    assert.equal(await repository.findValid(rotated.replacement.token, { type: 'refresh' }), null);
  } finally { await repository.close(); }
});
