'use strict';

import Hash, { HashManager, HashScope } from './hash/index.js';
import { LegacyHash } from './app/index.js';
import core from './core/index.js';
import {
  getDefaultHashRuntime,
  getCoreHashRuntime,
  disposeDefaultHashRuntimes,
  setCoreHashRuntime,
} from './runtime/registry.js';
import { zeroize } from './enc/Encoding.js';

const instance = getDefaultHashRuntime();
// The root facade uses one canonical state owner. Core operations select the
// core-v1 compatibility policy per call instead of maintaining a second pepper,
// FIPS, scheduler, hook, and metrics universe.
setCoreHashRuntime(instance);

/**
 * Historical callable facade. Existing code keeps using:
 *   const hasher = hash();
 */
function hash() { return instance; }

Object.defineProperties(hash, {
  Hash: { enumerable: true, value: Hash },
  HashManager: { enumerable: true, value: HashManager },
  HashScope: { enumerable: true, value: HashScope },
  LegacyHash: { enumerable: true, value: LegacyHash },
  instance: { enumerable: true, get: getDefaultHashRuntime },
  core: { enumerable: true, value: core },
});

// Exact historical functional surface.
hash.password = core.password;
hash.sum = core.sum;
hash.sumStream = core.sumStream;
hash.sumFile = core.sumFile;
hash.hmac = core.hmac;
hash.b64url = core.b64url;
hash.hex = core.hex;
hash.stableStringify = core.stableStringify;
hash.ctEqual = core.ctEqual;
hash.randomBytesSafe = core.randomBytesSafe;
hash.hooks = core.hooks;
hash.use = core.use;
hash.supportedAlgos = core.supportedAlgos;
hash.stats = core.stats;

// Cross-surface controls are transactional instead of silently swallowing errors.
hash.setPepper = function setPepper(secret, id = 'legacy') {
  const focused = getDefaultHashRuntime();
  const functional = getCoreHashRuntime();
  const runtimes = Array.from(new Set([focused, functional]));
  const previous = runtimes.map((runtime) => runtime.getPepper());
  try {
    for (const runtime of runtimes) runtime.setPepper(secret, id);
  } catch (error) {
    for (let index = 0; index < runtimes.length; index++) {
      try { runtimes[index].setPepper(previous[index], id); } catch {}
    }
    throw error;
  } finally {
    zeroize(...previous);
  }
  return hash;
};

hash.getPepper = function getPepper() {
  return getDefaultHashRuntime().getPepper() ?? getCoreHashRuntime().getPepper();
};

hash.setPepperKeyring = function setPepperKeyring(keys, options = {}) {
  for (const runtime of new Set([getDefaultHashRuntime(), getCoreHashRuntime()])) runtime.setPepperKeyring(keys, options);
  return hash;
};

hash.rotatePepper = function rotatePepper(entry, options = {}) {
  for (const runtime of new Set([getDefaultHashRuntime(), getCoreHashRuntime()])) runtime.rotatePepper(entry, options);
  return hash;
};

hash.setFIPSOnly = function setFIPSOnly(flag) {
  for (const runtime of new Set([getDefaultHashRuntime(), getCoreHashRuntime()])) runtime.setFIPSOnly(flag);
  return hash;
};

hash.getFIPSOnly = function getFIPSOnly() {
  return getDefaultHashRuntime().getFIPSOnly() || getCoreHashRuntime().getFIPSOnly();
};

// Additive enterprise conveniences on the facade itself.
hash.create = (options = {}) => new HashManager(options);
hash.createFocused = (options = {}) => new Hash(options);
hash.make = instance.make.bind(instance);
hash.check = instance.check.bind(instance);
hash.verify = instance.verify.bind(instance);
hash.verifyAndUpgrade = instance.verifyAndUpgrade.bind(instance);
hash.inspect = instance.inspect.bind(instance);
hash.profile = instance.profile.bind(instance);
hash.with = instance.with.bind(instance);
hash.driver = instance.driver.bind(instance);
hash.forTenant = instance.forTenant.bind(instance);
hash.capabilities = instance.capabilities.bind(instance);
hash.health = instance.health.bind(instance);
hash.doctor = instance.doctor.bind(instance);
hash.prometheus = instance.prometheus.bind(instance);
hash.dispose = disposeDefaultHashRuntimes;

export default hash;
export { hash, Hash, HashManager, HashScope, LegacyHash };

export { HashRuntime } from './runtime/HashRuntime.js';
export { KdfScheduler } from './runtime/KdfScheduler.js';
export { KdfExecutor } from './runtime/KdfExecutor.js';
export { KdfWorkerPool } from './runtime/KdfWorkerPool.js';
export { HashPolicy, validatePolicy } from './policy/HashPolicy.js';
export { PolicyRegistry } from './policy/PolicyRegistry.js';
export { BUILTIN_PROFILES, HASH_PROFILES } from './policy/profiles.js';
export { PepperKeyring } from './secrets/PepperKeyring.js';
export { SecretBuffer } from './secrets/SecretBuffer.js';
export { PhcCodec } from './formats/PhcCodec.js';
export { LegacyCodec } from './formats/LegacyCodec.js';
export { HashInspector } from './formats/HashInspector.js';
export { PasswordVerificationResult } from './password/PasswordVerificationResult.js';
export { PasswordBuilder } from './password/PasswordBuilder.js';
export { DigestBuilder } from './digest/DigestBuilder.js';
export { MacBuilder } from './mac/MacBuilder.js';
export { HashMetrics } from './observability/HashMetrics.js';
export { HashAudit } from './observability/HashAudit.js';
export { HashHealth } from './observability/HashHealth.js';
export { HookBus, HASH_HOOKS } from './plugins/HookBus.js';
export { PluginManager } from './plugins/PluginManager.js';
export * from './errors/HashError.js';

export * from './integrations/index.js';
export * from './operations/index.js';
export { createTestHash, MemoryPepperResolver, FIXED_SALT } from './testing/index.js';
export { runCli } from './cli/run.js';
export { validateHashConfig, assertHashConfig } from './config/validate.js';
export { HashDiagnostics } from './observability/HashDiagnostics.js';
