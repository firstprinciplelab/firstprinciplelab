'use strict';

// RawNode Redis public entry point. Every topology exposes the same high-level
// surface; only routing and failover ownership differ internally.

import { IoRedisAdapter } from './skins/ioredis/adapter.js';
import { RedisCluster } from './skins/cluster/index.js';
import { RedisSentinel } from './skins/sentinel/index.js';
import { normalizeRedisOptions, parseRedisEndpoint } from './config/options.js';
import { parseRedisAddress } from './topology/Endpoint.js';
import { RedisConfigurationError } from './public/errors.js';

function normalizeDriver(value) {
  const driver = String(value || 'standalone').trim().toLowerCase();
  if (['single', 'normal', 'default', 'redis'].includes(driver)) return 'standalone';
  if (['redis-cluster', 'clustered'].includes(driver)) return 'cluster';
  if (['redis-sentinel', 'failover'].includes(driver)) return 'sentinel';
  return driver;
}

function normalizeFactoryInput(input, overrides = undefined) {
  if (typeof input === 'string' || input instanceof URL) {
    return { ...(overrides || {}), url: String(input) };
  }
  if (input == null) return { ...(overrides || {}) };
  if (typeof input !== 'object' || Array.isArray(input)) {
    throw new RedisConfigurationError('createClient(options) expects a Redis URL or configuration object.', {
      code: 'REDIS_CONFIG_INVALID',
    });
  }
  return { ...input, ...(overrides || {}) };
}

function normalizeSeed(input, defaultPort = 6379) {
  if (typeof input === 'string' && /^[a-z][a-z0-9+.-]*:\/\//i.test(input)) {
    const parsed = parseRedisEndpoint(input, { port: defaultPort });
    if (parsed.path) {
      throw new RedisConfigurationError('Redis Cluster and Sentinel endpoints cannot use Unix-domain socket URLs.', {
        code: 'REDIS_TOPOLOGY_UNIX_SOCKET_UNSUPPORTED',
      });
    }
    return { host: parsed.host, port: parsed.port };
  }
  return parseRedisAddress(input, defaultPort);
}

function normalizeSeedList(input, defaultPort) {
  if (input == null) return [];
  const values = Array.isArray(input)
    ? input
    : String(input).split(',').map((entry) => entry.trim()).filter(Boolean);
  return values.map((entry) => normalizeSeed(entry, defaultPort));
}

function clusterSeeds(options) {
  return normalizeSeedList(
    options.nodes ?? options.startupNodes ?? options.clusterNodes ?? options.cluster?.nodes,
    6379,
  );
}

function sentinelSeeds(options) {
  return normalizeSeedList(
    options.sentinels ?? options.sentinel?.sentinels,
    26379,
  );
}

/**
 * Create a topology-neutral Redis client.
 *
 * Supported inputs:
 *   createClient('redis://user:pass@127.0.0.1:6379/0')
 *   createClient({ profile: 'enterprise', host: '127.0.0.1' })
 *   createClient({ driver: 'cluster', nodes: [...] })
 *   createClient({ driver: 'sentinel', sentinels: [...], masterName: 'main' })
 */
export function createClient(input = {}, overrides = undefined) {
  const source = normalizeFactoryInput(input, overrides);
  const driver = normalizeDriver(source.driver || source.cluster?.enabled && 'cluster' || source.sentinel?.enabled && 'sentinel');
  const options = normalizeRedisOptions({ ...source, driver });

  if (driver === 'cluster') {
    const nodes = clusterSeeds(options);
    if (!nodes.length) {
      throw new RedisConfigurationError('Redis Cluster requires nodes, startupNodes, or cluster.nodes.', {
        code: 'REDIS_CLUSTER_SEEDS_REQUIRED',
      });
    }
    return new RedisCluster(nodes, options);
  }

  if (driver === 'sentinel') {
    const sentinels = sentinelSeeds(options);
    const masterName = options.masterName ?? options.master ?? options.sentinel?.masterName;
    if (!sentinels.length) {
      throw new RedisConfigurationError('Redis Sentinel requires sentinels or sentinel.sentinels.', {
        code: 'REDIS_SENTINEL_ENDPOINTS_REQUIRED',
      });
    }
    if (!masterName) {
      throw new RedisConfigurationError('Redis Sentinel requires masterName or sentinel.masterName.', {
        code: 'REDIS_SENTINEL_MASTER_REQUIRED',
      });
    }
    return new RedisSentinel(sentinels, masterName, options);
  }

  if (driver !== 'standalone') {
    throw new RedisConfigurationError(`Unsupported Redis driver: ${driver}`, {
      code: 'REDIS_DRIVER_UNSUPPORTED',
      details: { driver },
    });
  }

  return new IoRedisAdapter(options);
}

export function createCluster(nodes, options = {}) {
  const normalized = normalizeRedisOptions({ ...options, driver: 'cluster', nodes });
  return new RedisCluster(normalizeSeedList(nodes, 6379), normalized);
}

export function createSentinel(sentinels, masterName, options = {}) {
  const normalized = normalizeRedisOptions({ ...options, driver: 'sentinel', sentinels, masterName });
  return new RedisSentinel(normalizeSeedList(sentinels, 26379), masterName, normalized);
}

export { RawNodeRedis, RawNodeRedisError, RawNodeRedis as Redis } from './client.js';
export { RedisConnection, RedisConnection as Connection, RedisConnectionError, REDIS_CONNECTION_STATUS } from './core/connection.js';
export { IoRedisAdapter } from './skins/ioredis/adapter.js';
export { RedisCluster, RedisCluster as Cluster } from './skins/cluster/index.js';
export { RedisSentinel, RedisSentinel as Sentinel } from './skins/sentinel/index.js';
export { KeyMutationChain } from './skins/fluent/chain.js';
export { TransactionChain } from './skins/fluent/transaction.js';
export { ScriptManager } from './utils/scripts.js';
export { StreamManager } from './utils/streams.js';
export { FunctionManager, RedisFunctionManager } from './features/functions/FunctionManager.js';
export { RedisPrimitives, FencedLockLease } from './features/primitives/index.js';
export { DistributedPrimitives, RedisLease } from './features/primitives/DistributedPrimitives.js';
export { EnterpriseStreams, DeadLetterManager, DelayedStreamQueue } from './features/streams/EnterpriseStreams.js';
export { RedisCodecClient, RedisNamespaceClient, codecs } from './features/codecs/index.js';
export { ClientTrackingCache } from './features/tracking/ClientTrackingCache.js';
export { PubSubManager } from './core/pubsub.js';
export { ConnectionPool, ConnectionLease } from './pool/ConnectionPool.js';
export { ClusterTopology } from './topology/ClusterTopology.js';
export { SentinelTopology } from './topology/SentinelTopology.js';
export { normalizeRedisOptions, parseRedisEndpoint, validateRedisOptions, safeRedisOptions, RedisConfiguration, RedisConfiguration as Configuration } from './config/options.js';
export * from './public/errors.js';
export * from './observability/index.js';
export { RedisDoctor, RedisDoctor as Doctor, runRedisDoctor, formatDoctorReport } from './doctor/index.js';
export { RedisRoleManager, RedisRoleManager as RoleManager  } from './pool/RedisRoleManager.js';
export { RedisNamespaceClient as RedisNamespace } from './features/codecs/index.js';
export * from './compatibility/index.js';
export {
  REDIS_COMMAND_CATALOGUE,
  REDIS_COMMAND_CATALOGUE_VERSION,
  commandCatalogueSnapshot,
  getCommandCatalogueEntry,
  hasCommandCatalogueEntry,
  listCommandCatalogueEntries,
  validateCommandCatalogue,
} from './commands/catalog/index.js';

export default createClient;
