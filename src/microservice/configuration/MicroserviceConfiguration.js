'use strict';

import { resolveMicroserviceCompatibilityProfile } from '../compatibility/CompatibilityProfile.js';
import {
  bool,
  csv,
  deepFreeze,
  deepMerge,
  integer,
  number,
  parseBytes,
  parseDurationMs,
  string,
} from '../support/safe.js';
import { MicroserviceConfigurationError } from '../errors/MicroserviceError.js';

const DISCOVERY_DRIVERS = new Set(['memory', 'static', 'redis', 'composite']);
const STORE_DRIVERS = new Set(['memory', 'redis', 'rawmongo', 'mongo']);
const DEAD_LETTER_DRIVERS = new Set(['memory', 'redis', 'rawmongo', 'mongo']);
const BALANCERS = new Set(['round-robin', 'least-outstanding', 'ewma', 'rendezvous', 'random']);

export class MicroserviceConfiguration {
  constructor(input = {}) {
    const profileName = string(
      input.profile,
      process.env.NODE_ENV === 'production' ? 'production' : 'enterprise',
    );
    this.profile = resolveMicroserviceCompatibilityProfile(
      profileName,
      input.compatibilityOverrides || {},
    );
    const source = deepMerge(defaults(this.profile), input);
    this.value = deepFreeze(normalize(source, this.profile));
  }

  get(path, fallback = undefined) {
    const parts = String(path || '').split('.').filter(Boolean);
    let value = this.value;
    for (const part of parts) {
      if (!value || typeof value !== 'object' || !(part in value)) return fallback;
      value = value[part];
    }
    return value === undefined ? fallback : value;
  }

  toJSON() { return this.value; }
  snapshot() { return this.value; }
}

function defaults(profile) {
  const profileName = profile?.name || String(profile || 'enterprise');
  const production = profileName === 'production' || profileName === 'strict';
  const hardened = profile?.strictContracts === true;
  const redisAvailable = Boolean(process.env.REDIS_URL || process.env.REDIS_HOST);
  const mongoAvailable = Boolean(
    process.env.MONGO_URI
    || process.env.MONGO_URL
    || process.env.MONGODB_URI
    || process.env.DB_URL,
  );

  return {
    enabled: true,
    profile: profileName,
    application: 'rawnode',
    namespace: 'default',
    instanceId: null,
    buildId: process.env.RAWNODE_BUILD_ID || null,
    autoStart: true,
    preferLocal: profile?.localFirst !== false,
    definitionFiles: ['app/Microservices/register.js'],

    discovery: {
      driver: redisAvailable ? 'redis' : 'memory',
      required: profile?.requireDistributedRegistry === true,
      failClosed: profile?.failClosedDiscovery === true,
      includeDegraded: profile?.advertiseDegradedInstances === true,
      cacheTtlMs: 1_000,
      staleWhileRevalidateMs: 5_000,
      negativeTtlMs: 500,
      pruneIntervalMs: 5_000,
      leaseTtlMs: 30_000,
      renewEveryMs: 10_000,
      maxRenewalFailures: 2,
      prefix: 'rawnode:microservice:',
      static: {},
    },

    registration: {
      enabled: true,
      state: 'ready',
      zone: process.env.RAWNODE_ZONE || null,
      region: process.env.RAWNODE_REGION || null,
      weight: 100,
      tags: [],
      metadata: {},
      endpoints: {},
    },

    contracts: {
      maxServices: 10_000,
      maxOperationsPerService: 10_000,
      maxManifestBytes: 32 * 1024 * 1024,
      compatibility: 'major',
      freeze: profile?.freezeContracts === true,
    },

    operations: {
      timeoutMs: 15_000,
      maxPayloadBytes: 8 * 1024 * 1024,
      maxResponseBytes: 16 * 1024 * 1024,
      maxMetadataBytes: 64 * 1024,
      maxMiddlewareDepth: 64,
    },

    clients: {
      balancer: 'ewma',
      localFirst: profile?.localFirst !== false,
      maxEndpoints: 10_000,
      healthEjectionMs: 15_000,
    },

    retry: {
      enabled: true,
      maxAttempts: 3,
      baseDelayMs: 25,
      maxDelayMs: 1_000,
      jitter: 0.2,
      budget: { capacity: 100, refillPerSecond: 10 },
    },

    circuit: {
      enabled: true,
      minimumRequests: 20,
      failureThreshold: 0.5,
      slowThresholdMs: 2_000,
      slowThreshold: 0.5,
      windowMs: 30_000,
      openMs: 10_000,
      halfOpenMaxCalls: 3,
    },

    bulkhead: {
      enabled: true,
      maxConcurrent: 256,
      maxQueued: 1_024,
      queueTimeoutMs: 5_000,
    },

    idempotency: {
      enabled: true,
      driver: redisAvailable ? 'redis' : mongoAvailable ? 'rawmongo' : 'memory',
      collection: 'microservice_idempotency',
      ttlMs: 24 * 60 * 60_000,
      pendingTtlMs: 60_000,
      renewPending: true,
      renewEveryMs: 20_000,
      pollMs: 25,
      maxEntries: 100_000,
      prefix: 'rawnode:microservice:idempotency:',
      requiredForCommands: profile?.requireIdempotencyForCommands === true,
    },

    inbox: {
      enabled: true,
      driver: mongoAvailable ? 'rawmongo' : redisAvailable ? 'redis' : 'memory',
      collection: 'microservice_inbox',
      prefix: 'rawnode:microservice:inbox:',
      ttlMs: 24 * 60 * 60_000,
      processingTtlMs: 60_000,
      renewProcessing: true,
      renewEveryMs: 20_000,
      pollMs: 25,
      maxEntries: 100_000,
    },

    workflows: {
      enabled: true,
      driver: mongoAvailable ? 'rawmongo' : redisAvailable ? 'redis' : 'memory',
      collection: 'microservice_workflows',
      prefix: 'rawnode:microservice:workflow:',
      maxSteps: 1_000,
      maxConcurrent: 128,
      retentionMs: 30 * 24 * 60 * 60_000,
      leaseTtlMs: 30_000,
      renewEveryMs: 10_000,
      closeTimeoutMs: 10_000,
      recovery: {
        enabled: profile?.requireDurableWorkflowStore === true,
        scanEveryMs: 5_000,
        batchSize: 50,
      },
    },

    deadLetters: {
      enabled: true,
      driver: mongoAvailable ? 'rawmongo' : redisAvailable ? 'redis' : 'memory',
      collection: 'microservice_dead_letters',
      prefix: 'rawnode:microservice:dead-letter:',
      maxEntries: 100_000,
      retentionMs: 30 * 24 * 60 * 60_000,
    },

    security: {
      enabled: production || hardened,
      // Enterprise/strict semantics reject unsigned remote envelopes through the
      // profile enforcer. A boot-time key is mandatory only when the deployment
      // explicitly enables signing, and always for production/strict profiles.
      requireSignatures: production,
      keyId: process.env.MICROSERVICE_KEY_ID || 'microservice-v1',
      key: process.env.MICROSERVICE_KEY || null,
      clockSkewMs: 30_000,
      maxAgeMs: 5 * 60_000,
      replayTtlMs: 10 * 60_000,
      minimumKeyBytes: profile.minimumSigningKeyBytes,
      failClosedAuthorization: profile?.failClosedSecurity === true,
      trust: {},
    },

    observability: {
      enabled: true,
      prefix: 'rawnode_microservice',
      historyLimit: 1_024,
      maxSeries: 16_384,
      slowMs: 250,
      recordPayloads: false,
    },

    http: {
      enabled: true,
      path: '/_rawnode/microservice/:service/:operation',
      healthPath: '/_rawnode/microservice/health',
      manifestPath: '/_rawnode/microservice/manifest',
      exposeInternalRoutes: !production,
      maxSockets: 1_024,
      keepAlive: true,
    },

    events: { enabled: true, durable: false, prefix: 'microservice', outboxBinding: null },
    studio: { enabled: !production, mutations: false },
    shutdown: { drainTimeoutMs: 15_000, closeTimeoutMs: 10_000 },
  };
}

function normalize(source, profile) {
  const driver = String(source.discovery?.driver || 'memory').toLowerCase();
  if (!DISCOVERY_DRIVERS.has(driver)) {
    throw new MicroserviceConfigurationError(
      `Unsupported discovery driver '${driver}'.`,
      { code: 'MICROSERVICE_DISCOVERY_DRIVER_INVALID' },
    );
  }

  const idempotencyDriver = normalizeStoreDriver(source.idempotency?.driver, 'memory', 'idempotency');
  const inboxDriver = normalizeStoreDriver(source.inbox?.driver, 'memory', 'inbox');
  const workflowDriver = normalizeStoreDriver(source.workflows?.driver, 'memory', 'workflow');
  const deadLetterDriver = normalizeDeadLetterDriver(source.deadLetters?.driver, 'memory');
  const balancer = String(source.clients?.balancer || 'ewma').toLowerCase();
  if (!BALANCERS.has(balancer)) {
    throw new MicroserviceConfigurationError(
      `Unsupported load balancer '${balancer}'.`,
      { code: 'MICROSERVICE_BALANCER_INVALID' },
    );
  }

  const output = {
    ...source,
    enabled: bool(source.enabled, true),
    profile: profile.name,
    application: string(source.application, 'rawnode'),
    namespace: string(source.namespace, 'default'),
    instanceId: string(source.instanceId, null),
    buildId: string(source.buildId, null),
    autoStart: bool(source.autoStart, true),
    preferLocal: bool(source.preferLocal, profile.localFirst),
    definitionFiles: csv(source.definitionFiles, ['app/Microservices/register.js']),

    discovery: {
      ...source.discovery,
      driver,
      required: bool(source.discovery?.required, profile.requireDistributedRegistry),
      failClosed: bool(source.discovery?.failClosed, profile.failClosedDiscovery),
      includeDegraded: bool(source.discovery?.includeDegraded, profile.advertiseDegradedInstances),
      cacheTtlMs: parseDurationMs(source.discovery?.cacheTtlMs, 1_000, { min: 0 }),
      staleWhileRevalidateMs: parseDurationMs(source.discovery?.staleWhileRevalidateMs, 5_000, { min: 0 }),
      negativeTtlMs: parseDurationMs(source.discovery?.negativeTtlMs, 500, { min: 0 }),
      pruneIntervalMs: parseDurationMs(source.discovery?.pruneIntervalMs, 5_000, { min: 100 }),
      leaseTtlMs: parseDurationMs(source.discovery?.leaseTtlMs, 30_000, { min: 1_000 }),
      renewEveryMs: parseDurationMs(source.discovery?.renewEveryMs, 10_000, { min: 250 }),
      maxRenewalFailures: integer(source.discovery?.maxRenewalFailures, 2, 1, 100),
      prefix: string(source.discovery?.prefix, 'rawnode:microservice:'),
    },

    registration: {
      ...source.registration,
      enabled: bool(source.registration?.enabled, true),
      state: string(source.registration?.state, 'ready'),
      weight: number(source.registration?.weight, 100, 0.001, 1_000_000),
      tags: csv(source.registration?.tags, []),
    },

    contracts: {
      ...source.contracts,
      maxServices: integer(source.contracts?.maxServices, 10_000, 1),
      maxOperationsPerService: integer(source.contracts?.maxOperationsPerService, 10_000, 1),
      maxManifestBytes: parseBytes(source.contracts?.maxManifestBytes, 32 * 1024 * 1024, { min: 1 }),
      freeze: bool(source.contracts?.freeze, profile.freezeContracts),
    },

    operations: {
      ...source.operations,
      timeoutMs: parseDurationMs(source.operations?.timeoutMs, 15_000, { min: 1 }),
      maxPayloadBytes: parseBytes(source.operations?.maxPayloadBytes, 8 * 1024 * 1024, { min: 1 }),
      maxResponseBytes: parseBytes(source.operations?.maxResponseBytes, 16 * 1024 * 1024, { min: 1 }),
      maxMetadataBytes: parseBytes(source.operations?.maxMetadataBytes, 64 * 1024, { min: 1 }),
      maxMiddlewareDepth: integer(source.operations?.maxMiddlewareDepth, 64, 1, 1_024),
    },

    clients: {
      ...source.clients,
      balancer,
      localFirst: bool(source.clients?.localFirst, profile.localFirst),
      maxEndpoints: integer(source.clients?.maxEndpoints, 10_000, 1),
      healthEjectionMs: parseDurationMs(source.clients?.healthEjectionMs, 15_000, { min: 0 }),
    },

    retry: {
      ...source.retry,
      enabled: bool(source.retry?.enabled, true),
      maxAttempts: integer(source.retry?.maxAttempts, 3, 1, 100),
      baseDelayMs: parseDurationMs(source.retry?.baseDelayMs, 25, { min: 0 }),
      maxDelayMs: parseDurationMs(source.retry?.maxDelayMs, 1_000, { min: 0 }),
      jitter: number(source.retry?.jitter, 0.2, 0, 1),
      budget: {
        capacity: number(source.retry?.budget?.capacity, 100, 1),
        refillPerSecond: number(source.retry?.budget?.refillPerSecond, 10, 0),
      },
    },

    circuit: {
      ...source.circuit,
      enabled: bool(source.circuit?.enabled, true),
      minimumRequests: integer(source.circuit?.minimumRequests, 20, 1),
      failureThreshold: number(source.circuit?.failureThreshold, 0.5, 0, 1),
      slowThresholdMs: parseDurationMs(source.circuit?.slowThresholdMs, 2_000, { min: 0 }),
      slowThreshold: number(source.circuit?.slowThreshold, 0.5, 0, 1),
      windowMs: parseDurationMs(source.circuit?.windowMs, 30_000, { min: 1 }),
      openMs: parseDurationMs(source.circuit?.openMs, 10_000, { min: 1 }),
      halfOpenMaxCalls: integer(source.circuit?.halfOpenMaxCalls, 3, 1),
    },

    bulkhead: {
      ...source.bulkhead,
      enabled: bool(source.bulkhead?.enabled, true),
      maxConcurrent: integer(source.bulkhead?.maxConcurrent, 256, 1),
      maxQueued: integer(source.bulkhead?.maxQueued, 1_024, 0),
      queueTimeoutMs: parseDurationMs(source.bulkhead?.queueTimeoutMs, 5_000, { min: 0 }),
    },

    idempotency: {
      ...source.idempotency,
      driver: idempotencyDriver,
      enabled: bool(source.idempotency?.enabled, true),
      ttlMs: parseDurationMs(source.idempotency?.ttlMs, 86_400_000, { min: 1 }),
      pendingTtlMs: parseDurationMs(source.idempotency?.pendingTtlMs, 60_000, { min: 1 }),
      renewPending: bool(source.idempotency?.renewPending, true),
      renewEveryMs: parseDurationMs(source.idempotency?.renewEveryMs, 20_000, { min: 10 }),
      pollMs: parseDurationMs(source.idempotency?.pollMs, 25, { min: 1 }),
      maxEntries: integer(source.idempotency?.maxEntries, 100_000, 1),
      requiredForCommands: bool(
        source.idempotency?.requiredForCommands,
        profile.requireIdempotencyForCommands,
      ),
    },

    inbox: {
      ...source.inbox,
      driver: inboxDriver,
      enabled: bool(source.inbox?.enabled, true),
      ttlMs: parseDurationMs(source.inbox?.ttlMs, 86_400_000, { min: 1 }),
      processingTtlMs: parseDurationMs(source.inbox?.processingTtlMs, 60_000, { min: 1 }),
      renewProcessing: bool(source.inbox?.renewProcessing, true),
      renewEveryMs: parseDurationMs(source.inbox?.renewEveryMs, 20_000, { min: 10 }),
      pollMs: parseDurationMs(source.inbox?.pollMs, 25, { min: 1 }),
      maxEntries: integer(source.inbox?.maxEntries, 100_000, 1),
    },

    workflows: {
      ...source.workflows,
      driver: workflowDriver,
      enabled: bool(source.workflows?.enabled, true),
      maxSteps: integer(source.workflows?.maxSteps, 1_000, 1),
      maxConcurrent: integer(source.workflows?.maxConcurrent, 128, 1),
      retentionMs: parseDurationMs(source.workflows?.retentionMs, 2_592_000_000, { min: 1 }),
      leaseTtlMs: parseDurationMs(source.workflows?.leaseTtlMs, 30_000, { min: 1_000 }),
      renewEveryMs: parseDurationMs(source.workflows?.renewEveryMs, 10_000, { min: 250 }),
      closeTimeoutMs: parseDurationMs(source.workflows?.closeTimeoutMs, 10_000, { min: 0 }),
      recovery: {
        ...(source.workflows?.recovery || {}),
        enabled: bool(
          source.workflows?.recovery?.enabled,
          profile.requireDurableWorkflowStore === true,
        ),
        scanEveryMs: parseDurationMs(source.workflows?.recovery?.scanEveryMs, 5_000, { min: 250 }),
        batchSize: integer(source.workflows?.recovery?.batchSize, 50, 1, 10_000),
      },
    },

    deadLetters: {
      ...source.deadLetters,
      driver: deadLetterDriver,
      enabled: bool(source.deadLetters?.enabled, true),
      maxEntries: integer(source.deadLetters?.maxEntries, 100_000, 1),
      retentionMs: parseDurationMs(source.deadLetters?.retentionMs, 2_592_000_000, { min: 1 }),
    },

    security: {
      ...source.security,
      enabled: bool(source.security?.enabled, false),
      requireSignatures: bool(source.security?.requireSignatures, false),
      clockSkewMs: parseDurationMs(source.security?.clockSkewMs, 30_000, { min: 0 }),
      maxAgeMs: parseDurationMs(source.security?.maxAgeMs, 300_000, { min: 1 }),
      replayTtlMs: parseDurationMs(source.security?.replayTtlMs, 600_000, { min: 1 }),
      minimumKeyBytes: integer(
        source.security?.minimumKeyBytes,
        profile.minimumSigningKeyBytes,
        16,
        1_024,
      ),
      failClosedAuthorization: bool(
        source.security?.failClosedAuthorization,
        profile.failClosedSecurity,
      ),
    },

    observability: {
      ...source.observability,
      enabled: bool(source.observability?.enabled, true),
      historyLimit: integer(source.observability?.historyLimit, 1_024, 0),
      maxSeries: integer(source.observability?.maxSeries, 16_384, 1),
      slowMs: parseDurationMs(source.observability?.slowMs, 250, { min: 0 }),
      recordPayloads: bool(source.observability?.recordPayloads, false),
    },

    http: {
      ...source.http,
      enabled: bool(source.http?.enabled, true),
      exposeInternalRoutes: bool(source.http?.exposeInternalRoutes, false),
      maxSockets: integer(source.http?.maxSockets, 1_024, 1),
      keepAlive: bool(source.http?.keepAlive, true),
    },

    events: {
      ...source.events,
      enabled: bool(source.events?.enabled, true),
      durable: bool(source.events?.durable, false),
      prefix: string(source.events?.prefix, 'microservice'),
      outboxBinding: string(source.events?.outboxBinding, null),
    },

    studio: {
      ...source.studio,
      enabled: bool(source.studio?.enabled, false),
      mutations: bool(source.studio?.mutations, false),
    },

    shutdown: {
      ...source.shutdown,
      drainTimeoutMs: parseDurationMs(source.shutdown?.drainTimeoutMs, 15_000, { min: 0 }),
      closeTimeoutMs: parseDurationMs(source.shutdown?.closeTimeoutMs, 10_000, { min: 0 }),
    },
  };

  enforceConfigurationInvariants(output, profile);
  return output;
}

function enforceConfigurationInvariants(output, profile) {
  if (output.discovery.renewEveryMs >= output.discovery.leaseTtlMs) {
    throw new MicroserviceConfigurationError(
      'discovery.renewEveryMs must be smaller than discovery.leaseTtlMs.',
      { code: 'MICROSERVICE_LEASE_INTERVAL_INVALID' },
    );
  }

  if (output.idempotency.renewPending) {
    if (output.idempotency.renewEveryMs >= output.idempotency.pendingTtlMs) {
      throw new MicroserviceConfigurationError(
        'idempotency.renewEveryMs must be smaller than idempotency.pendingTtlMs.',
        { code: 'MICROSERVICE_IDEMPOTENCY_RENEWAL_INTERVAL_INVALID' },
      );
    }
  } else if (output.idempotency.pendingTtlMs <= output.operations.timeoutMs) {
    throw new MicroserviceConfigurationError(
      'idempotency.pendingTtlMs must exceed operations.timeoutMs when pending lease renewal is disabled.',
      { code: 'MICROSERVICE_IDEMPOTENCY_PENDING_TTL_UNSAFE' },
    );
  }

  if (output.inbox.renewProcessing && output.inbox.renewEveryMs >= output.inbox.processingTtlMs) {
    throw new MicroserviceConfigurationError(
      'inbox.renewEveryMs must be smaller than inbox.processingTtlMs.',
      { code: 'MICROSERVICE_INBOX_RENEWAL_INTERVAL_INVALID' },
    );
  }

  if (output.workflows.renewEveryMs >= output.workflows.leaseTtlMs) {
    throw new MicroserviceConfigurationError(
      'workflows.renewEveryMs must be smaller than workflows.leaseTtlMs.',
      { code: 'MICROSERVICE_WORKFLOW_RENEWAL_INTERVAL_INVALID' },
    );
  }

  if (
    profile.advertiseDegradedInstances === false
    && output.registration.state === 'degraded'
  ) {
    throw new MicroserviceConfigurationError(
      `Profile '${profile.name}' does not permit degraded instances to be advertised.`,
      { code: 'MICROSERVICE_DEGRADED_ADVERTISEMENT_FORBIDDEN' },
    );
  }

  if (
    profile.requireDistributedRegistry
    && !output.discovery.required
  ) {
    throw new MicroserviceConfigurationError(
      `Profile '${profile.name}' requires discovery.required=true.`,
      { code: 'MICROSERVICE_DISCOVERY_REQUIRED_BY_PROFILE' },
    );
  }

  if (
    profile.requireSigningKeyAtBoot === true
    && !output.security.requireSignatures
  ) {
    throw new MicroserviceConfigurationError(
      `Profile '${profile.name}' requires signed remote service envelopes.`,
      { code: 'MICROSERVICE_SIGNATURES_REQUIRED_BY_PROFILE' },
    );
  }

  if (
    profile.requireSigningKeyAtBoot === true
    && output.security.requireSignatures
    && !output.security.key
    && !Object.keys(output.security.trust || {}).length
  ) {
    throw new MicroserviceConfigurationError(
      'Signed microservice envelopes require MICROSERVICE_KEY or a configured trust key.',
      { code: 'MICROSERVICE_SIGNING_KEY_REQUIRED' },
    );
  }

  if (
    output.security.key
    && secretByteLength(output.security.key) < output.security.minimumKeyBytes
  ) {
    throw new MicroserviceConfigurationError(
      `Microservice signing keys must be at least ${output.security.minimumKeyBytes} bytes for profile '${profile.name}'.`,
      {
        code: 'MICROSERVICE_SIGNING_KEY_WEAK',
        details: { minimumBytes: output.security.minimumKeyBytes },
      },
    );
  }
}

function secretByteLength(value) {
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return value.byteLength;
  return Buffer.byteLength(String(value ?? ''));
}

function normalizeStoreDriver(value, fallback, label) {
  const driver = String(value || fallback).toLowerCase();
  if (!STORE_DRIVERS.has(driver)) {
    throw new MicroserviceConfigurationError(
      `Unsupported ${label} driver '${driver}'.`,
      { code: `MICROSERVICE_${label.toUpperCase()}_DRIVER_INVALID` },
    );
  }
  return driver === 'mongo' ? 'rawmongo' : driver;
}

function normalizeDeadLetterDriver(value, fallback) {
  const driver = String(value || fallback).toLowerCase();
  if (!DEAD_LETTER_DRIVERS.has(driver)) {
    throw new MicroserviceConfigurationError(
      `Unsupported dead-letter driver '${driver}'.`,
      { code: 'MICROSERVICE_DEAD_LETTER_DRIVER_INVALID' },
    );
  }
  return driver === 'mongo' ? 'rawmongo' : driver;
}

export default MicroserviceConfiguration;
