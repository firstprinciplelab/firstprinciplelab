'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

const ENV_KEYS = Object.keys(process.env).filter((key) => key.startsWith('CACHE_'));
const BASELINE = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));

function reset(overrides = {}) {
  for (const key of Object.keys(process.env)) if (key.startsWith('CACHE_')) delete process.env[key];
  for (const [key, value] of Object.entries(BASELINE)) process.env[key] = value;
  for (const [key, value] of Object.entries(overrides)) {
    if (value == null) delete process.env[key];
    else process.env[key] = String(value);
  }
}

async function configuration() {
  const url = new URL('../../config/cache.js', import.meta.url);
  url.searchParams.set('cache_provider_config_test', `${Date.now()}-${Math.random()}`);
  return (await import(url.href)).default;
}

test.after(() => reset());

test('cache configuration exposes provider orchestration without changing compatibility defaults', async () => {
  reset();
  const config = await configuration();
  assert.equal(config.profile, 'compat');
  assert.equal(config.redis.binding, 'redis.cache');
  assert.equal(config.redis.readyTimeoutMs, 5_000);
  assert.equal(config.invalidation.required, false);
  assert.deepEqual(config.boot.requiredStores, []);
  assert.equal(config.boot.storeConcurrency, 4);
  assert.equal(config.health.enabled, true);
  assert.equal(config.commands.enabled, true);
  assert.equal(config.route.required, false);
  assert.equal(config.view.required, false);
  assert.equal(config.model.required, false);
});

test('production provider settings are bounded and fail-fast when selected', async () => {
  reset({
    APP_ENV: 'production',
    CACHE_PROFILE: 'production',
    CACHE_REDIS_ENABLED: 'true',
    CACHE_REDIS_REQUIRED: 'true',
    CACHE_INVALIDATION: 'true',
    CACHE_INVALIDATION_REQUIRED: 'true',
    CACHE_REQUIRED_STORES: 'app,auth,rateLimit',
    CACHE_BOOT_CONCURRENCY: '8',
    CACHE_HEALTH_CHECK_ON_BOOT: 'true',
    CACHE_FAIL_FAST: 'true',
    CACHE_FREEZE_EXTENSIONS: 'true',
  });
  const config = await configuration();
  assert.equal(config.profile, 'production');
  assert.equal(config.redis.enabled, true);
  assert.equal(config.redis.required, true);
  assert.equal(config.invalidation.enabled, true);
  assert.equal(config.invalidation.required, true);
  assert.deepEqual(config.boot.requiredStores, ['app', 'auth', 'rateLimit']);
  assert.equal(config.boot.storeConcurrency, 8);
  assert.equal(config.boot.healthCheckOnBoot, true);
  assert.equal(config.boot.failFast, true);
  assert.equal(config.boot.freezeExtensions, true);
  assert.equal(config.serialization.checksum, true);
});
