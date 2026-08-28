'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  REDIS_COMPATIBILITY_PROFILES,
  resolveRedisCompatibilityProfile,
} from '../../compatibility/CompatibilityProfile.js';
import { normalizeRedisOptions } from '../../config/options.js';
import { RedisCluster } from '../../skins/cluster/index.js';

test('Redis compatibility profiles resolve explicitly without silent downgrade', () => {
  for (const name of ['compat', 'enterprise', 'production', 'strict', 'test']) {
    const profile = resolveRedisCompatibilityProfile(name);
    assert.equal(profile.name, name);
    assert.equal(profile.profile, name);
    assert.equal(Object.isFrozen(profile), true);
  }

  assert.equal(resolveRedisCompatibilityProfile('legacy').name, 'compat');
  assert.equal(resolveRedisCompatibilityProfile('v1').name, 'compat');
  assert.equal(resolveRedisCompatibilityProfile('prod').name, 'production');
  assert.throws(
    () => resolveRedisCompatibilityProfile('typo-profile'),
    (error) => error?.code === 'REDIS_PROFILE_INVALID'
      && error?.details?.requested === 'typo-profile'
      && error?.details?.supported?.includes('production'),
  );
});

test('production and strict profiles retain hardened command policy and lifecycle defaults', () => {
  const production = normalizeRedisOptions({ profile: 'production', autoConnect: false });
  assert.equal(production.profile, 'production');
  assert.equal(production.name, undefined, 'profile identity must not become CLIENT SETNAME');
  assert.equal(production.commandPolicy.dangerous, 'deny');
  assert.equal(production.commandPolicy.unknownClusterKeys, 'reject');
  assert.equal(production.commandPolicy.unknownMetadata, 'reject');
  assert.equal(production.commandPolicy.enforceExecutionDomains, true);
  assert.equal(production.gracefulShutdown.enabled, true);
  assert.equal(production.observability.enabled, true);

  const strict = normalizeRedisOptions({ profile: 'strict', autoConnect: false });
  assert.equal(strict.profile, 'strict');
  assert.equal(strict.commandPolicy.dynamicCatalogue, false);
  assert.equal(strict.bootstrap.ignoreUnsupported, false);
  assert.equal(strict.timeouts.defaultMs, 3_000);

  const customized = resolveRedisCompatibilityProfile({
    name: 'production',
    security: { requireTlsForPassword: false },
  });
  assert.equal(customized.name, 'production');
  assert.equal(customized.security.requireTlsForPassword, false);
  assert.equal(REDIS_COMPATIBILITY_PROFILES.production.security.requireTlsForPassword, true);
});

test('direct Cluster construction receives the same resolved profile contract', async () => {
  const cluster = new RedisCluster(['127.0.0.1:7000'], {
    profile: 'production',
    autoConnect: false,
    lazyConnect: true,
  });
  assert.equal(cluster.options.profile, 'production');
  assert.equal(cluster.options.unknownClusterKeys, 'reject');
  assert.equal(cluster.options.commandPolicy.unknownMetadata, 'reject');
  await cluster.close({ drain: false });
});
