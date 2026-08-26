'use strict';

import { resolveSecurityProfile } from '../compatibility/SecurityProfile.js';
import {
  boundedInteger,
  boundedNumber,
  currentEnvironment,
  deepFreeze,
  deepGet,
  deepMerge,
  isPlainObject,
  isProduction,
  parseBytes,
  parseDurationMs,
  redact,
} from '../support/safe.js';
import { SecurityConfigurationError } from '../support/errors.js';

const DEFAULTS = Object.freeze({
  enabled: true,
  profile: 'enterprise',
  failFast: undefined,
  bootSummary: false,
  discovery: { builtIn: true, tagged: true, tag: 'security', adapterTag: 'security.capability', freezeInProduction: false },
  posture: { enabled: true, cacheTtlMs: 30_000, timeoutMs: 10_000, concurrency: 8, historyLimit: 64, runOnBoot: false, diagnosticsOnBoot: false, lightweightOnBoot: true },
  audit: {
    enabled: true,
    sinks: ['memory'],
    queueMaxItems: 10_000,
    queueMaxBytes: 16 * 1024 * 1024,
    batchSize: 100,
    flushIntervalMs: 250,
    flushTimeoutMs: 5_000,
    jsonlSyncOnFlush: false,
    maxLineBytes: 1024 * 1024,
    verifyMaxEntries: 10_000_000,
    overflow: 'drop-oldest',
    chain: { enabled: true, key: null, stream: 'application' },
    redaction: { maxDepth: 16, maxKeys: 2048, maxStringBytes: 4096 },
    logger: { minSeverity: 'high', structured: false, includeEvidence: false, level: 'info' },
  },
  eventBridge: {
    enabled: false,
    includeRoutine: false,
    minSeverity: 'medium',
    patterns: [
      'auth:**', 'access:**', 'jwt:**', 'session:**', 'http:**', 'ws:**', 'websocket:**',
      'tcp:**', 'udp:**', 'unified:**', 'live:**', 'sdspa:**', 'editor:**', 'payment:**',
      'phone:**', 'mail:**', 'config:**', 'dotenv:**', 'fs:**', 'cache:**',
    ],
    include: [],
    exclude: [
      'http:request:received', 'http:request:dispatching', 'http:response:sent',
      'http:response:finished', 'http:response:closed', 'http:request:completed',
      'cache:hit', 'cache:miss', 'cache:get', 'cache:set', '**:heartbeat', '**:heartbeat:**',
      '**:health', '**:health:**', '**:metrics', '**:metrics:**', '**:debug', '**:debug:**',
      '**:tick', '**:tick:**',
    ],
    queueMaxItems: 2_048,
    batchSize: 64,
    maxArgs: 8,
    maxPayloadDepth: 5,
    maxPayloadKeys: 96,
    maxArrayItems: 32,
    maxStringBytes: 1_024,
    maxPayloadBytes: 32 * 1024,
    overflow: 'drop-new',
    drainOnClose: true,
  },
  admission: {
    enabled: true,
    driver: 'memory',
    binding: null,
    prefix: 'rawnode:security:admission:',
    maxEntries: 100_000,
    pruneIntervalMs: 30_000,
    default: { capacity: 120, refillPerSecond: 2, cost: 1 },
    policies: [],
  },
  concurrency: { maxKeys: 10_000, defaultLimit: 64, maxQueuedPerKey: 1_000, defaultTimeoutMs: 10_000 },
  risk: {
    enabled: true,
    maxPrincipals: 100_000,
    decayHalfLifeMs: 15 * 60_000,
    retentionMs: 24 * 60 * 60_000,
    challengeAt: undefined,
    denyAt: undefined,
    quarantineAt: undefined,
  },
  threat: { enabled: true, windowMs: 10 * 60_000, maxSignals: 100_000, autoIncident: true },
  incidents: {
    enabled: true,
    driver: 'memory',
    binding: null,
    collection: 'security_incidents',
    maxItems: 100_000,
    autoContain: false,
    actionTimeoutMs: 15_000,
    failFastActions: false,
  },
  quarantine: {
    enabled: true,
    driver: 'memory',
    binding: null,
    prefix: 'rawnode:security:quarantine:',
    collection: 'security_quarantine',
    failClosed: false,
    maxListLimit: 10_000,
    defaultTtlMs: 60 * 60_000,
    maxItems: 100_000,
  },
  cluster: {
    enabled: false,
    channel: 'rawnode:security:control',
    binding: null,
    key: null,
    namespace: 'default',
    maxBytes: 256 * 1024,
    clockSkewMs: 30_000,
    nonceTtlMs: 120_000,
    maxNonces: 100_000,
  },
  keys: {
    enabled: true,
    discoverOnBoot: false,
    fingerprintKey: null,
    references: [],
    warnBeforeExpiryMs: 14 * 24 * 60 * 60_000,
    maxReferences: 10_000,
  },
  context: {
    attachProperty: 'security',
    trustForwardedHeaders: undefined,
    trustTenantHeaders: false,
    trustDeviceHeaders: false,
    tenantHeaders: ['x-tenant-id'],
    requestIdHeaders: ['x-request-id', 'x-correlation-id'],
    fingerprintKey: null,
    includeUserAgent: false,
    includeIdentityNames: false,
    includeIdentityIds: false,
  },
  metrics: { enabled: true, prefix: 'rawnode_security', maxSeries: 4_096, historyLimit: 512 },
  health: { timeoutMs: 5_000, requirePosture: true },
  studio: { enabled: false, mutations: false, internalRoutes: false, requireLocal: true },
  attestation: {
    enabled: true,
    key: null,
    keyId: 'security-attestation-v1',
    issuer: 'RawNode',
    ttlMs: 15 * 60_000,
    maxTtlMs: 24 * 60 * 60_000,
    clockSkewMs: 30_000,
  },
  flightRecorder: { enabled: true, maxItems: 1_000, maxBytes: 8 * 1024 * 1024 },
  limits: {
    maxContextBytes: 128 * 1024,
    maxEventBytes: 256 * 1024,
    maxEvidenceBytes: 512 * 1024,
    maxPolicyCount: 10_000,
    maxCapabilityCount: 1_000,
    maxIncidentActions: 100,
  },
});

const ENUMS = Object.freeze({
  'audit.overflow': new Set(['drop-oldest', 'drop-new', 'block', 'error']),
  'audit.logger.minSeverity': new Set(['critical', 'high', 'medium', 'warning', 'low', 'info']),
  'eventBridge.minSeverity': new Set(['critical', 'high', 'medium', 'warning', 'low', 'info']),
  'eventBridge.overflow': new Set(['drop-new', 'drop-oldest']),
  'admission.driver': new Set(['memory', 'redis', 'custom']),
  'incidents.driver': new Set(['memory', 'rawmongo', 'custom']),
  'quarantine.driver': new Set(['memory', 'redis', 'rawmongo', 'custom']),
});

export class SecurityConfiguration {
  constructor(options = {}) {
    const environment = String(options.environment || currentEnvironment()).toLowerCase();
    const profileName = options.profile || (isProduction(environment) ? 'production' : 'enterprise');
    const profile = resolveSecurityProfile(profileName, options.profileOverrides || {});
    const merged = deepMerge(DEFAULTS, profile, options, {
      environment,
      profile: profile.name,
      failFast: options.failFast ?? profile.boot.mode === 'block',
      bootSummary: options.bootSummary ?? isProduction(environment),
      posture: {
        runOnBoot: options.posture?.runOnBoot ?? profile.boot.runPosture === true,
        diagnosticsOnBoot: options.posture?.diagnosticsOnBoot ?? false,
        lightweightOnBoot: options.posture?.lightweightOnBoot ?? true,
      },
      audit: { chain: { enabled: options.audit?.chain?.enabled ?? profile.audit.chain } },
      eventBridge: { enabled: options.eventBridge?.enabled ?? isProduction(environment) },
      discovery: { freezeInProduction: options.discovery?.freezeInProduction ?? isProduction(environment) },
      keys: { discoverOnBoot: options.keys?.discoverOnBoot ?? isProduction(environment) },
      health: { requirePosture: options.health?.requirePosture ?? isProduction(environment) },
      context: { trustForwardedHeaders: options.context?.trustForwardedHeaders ?? profile.context.trustForwardedHeaders },
      risk: {
        challengeAt: options.risk?.challengeAt ?? profile.risk.challengeAt,
        denyAt: options.risk?.denyAt ?? profile.risk.denyAt,
        quarantineAt: options.risk?.quarantineAt ?? profile.risk.quarantineAt,
      },
    });
    this.profile = profile;
    this.value = deepFreeze(normalize(merged, profile));
  }

  get(path, fallback = undefined) { return deepGet(this.value, path, fallback); }
  has(path) { return deepGet(this.value, path, undefined) !== undefined; }
  toJSON(options = {}) { return options.redact === false ? structuredCloneSafe(this.value) : redact(structuredCloneSafe(this.value)); }
  snapshot() { return this.toJSON(); }
}

function normalize(input, profile) {
  const output = deepMerge(input);
  output.enabled = output.enabled !== false;
  output.failFast = output.failFast === true;
  output.bootSummary = output.bootSummary !== false;

  output.posture.cacheTtlMs = parseDurationMs(output.posture.cacheTtlMs, 30_000);
  output.posture.timeoutMs = parseDurationMs(output.posture.timeoutMs, 10_000);
  output.posture.concurrency = boundedInteger(output.posture.concurrency, 8, 1, 256);
  output.posture.historyLimit = boundedInteger(output.posture.historyLimit, 64, 1, 10_000);
  output.posture.runOnBoot = output.posture.runOnBoot === true;
  output.posture.diagnosticsOnBoot = output.posture.diagnosticsOnBoot === true;
  output.posture.lightweightOnBoot = output.posture.lightweightOnBoot !== false;

  output.audit.queueMaxItems = boundedInteger(output.audit.queueMaxItems, 10_000, 1, 10_000_000);
  output.audit.queueMaxBytes = parseBytes(output.audit.queueMaxBytes, 16 * 1024 * 1024);
  output.audit.batchSize = boundedInteger(output.audit.batchSize, 100, 1, 10_000);
  output.audit.flushIntervalMs = parseDurationMs(output.audit.flushIntervalMs, 250);
  output.audit.flushTimeoutMs = parseDurationMs(output.audit.flushTimeoutMs, 5_000);
  output.audit.maxLineBytes = parseBytes(output.audit.maxLineBytes, 1024 * 1024);
  output.audit.verifyMaxEntries = boundedInteger(output.audit.verifyMaxEntries, 10_000_000, 1, 1_000_000_000);
  output.audit.logger = isPlainObject(output.audit.logger) ? output.audit.logger : {};
  output.audit.logger.minSeverity = String(output.audit.logger.minSeverity || 'high').toLowerCase();
  output.audit.logger.structured = output.audit.logger.structured === true;
  output.audit.logger.includeEvidence = output.audit.logger.includeEvidence === true;
  output.audit.logger.level = String(output.audit.logger.level || 'info');

  output.eventBridge = isPlainObject(output.eventBridge) ? output.eventBridge : {};
  output.eventBridge.enabled = output.eventBridge.enabled === true;
  output.eventBridge.includeRoutine = output.eventBridge.includeRoutine === true;
  output.eventBridge.minSeverity = String(output.eventBridge.minSeverity || 'medium').toLowerCase();
  output.eventBridge.patterns = stringArray(output.eventBridge.patterns);
  output.eventBridge.include = stringArray(output.eventBridge.include);
  output.eventBridge.exclude = stringArray(output.eventBridge.exclude);
  output.eventBridge.queueMaxItems = boundedInteger(output.eventBridge.queueMaxItems, 2_048, 1, 1_000_000);
  output.eventBridge.batchSize = boundedInteger(output.eventBridge.batchSize, 64, 1, 10_000);
  output.eventBridge.maxArgs = boundedInteger(output.eventBridge.maxArgs, 8, 1, 64);
  output.eventBridge.maxPayloadDepth = boundedInteger(output.eventBridge.maxPayloadDepth, 5, 1, 32);
  output.eventBridge.maxPayloadKeys = boundedInteger(output.eventBridge.maxPayloadKeys, 96, 1, 4_096);
  output.eventBridge.maxArrayItems = boundedInteger(output.eventBridge.maxArrayItems, 32, 1, 4_096);
  output.eventBridge.maxStringBytes = boundedInteger(output.eventBridge.maxStringBytes, 1_024, 16, 1_048_576);
  output.eventBridge.maxPayloadBytes = parseBytes(output.eventBridge.maxPayloadBytes, 32 * 1024);
  output.eventBridge.overflow = String(output.eventBridge.overflow || 'drop-new');
  output.eventBridge.drainOnClose = output.eventBridge.drainOnClose !== false;

  output.admission.maxEntries = boundedInteger(output.admission.maxEntries, 100_000, 1, 10_000_000);
  output.admission.pruneIntervalMs = parseDurationMs(output.admission.pruneIntervalMs, 30_000);
  output.admission.default.capacity = boundedNumber(output.admission.default.capacity, 120, 1, 1_000_000_000);
  output.admission.default.refillPerSecond = boundedNumber(output.admission.default.refillPerSecond, 2, 0, 1_000_000_000);
  output.admission.default.cost = boundedNumber(output.admission.default.cost, 1, 0.000001, 1_000_000_000);
  output.admission.policies = Array.isArray(output.admission.policies) ? output.admission.policies.map((entry) => ({ ...entry })) : [];

  output.concurrency.maxKeys = boundedInteger(output.concurrency.maxKeys, 10_000, 1, 1_000_000);
  output.concurrency.defaultLimit = boundedInteger(output.concurrency.defaultLimit, 64, 1, 100_000);
  output.concurrency.maxQueuedPerKey = boundedInteger(output.concurrency.maxQueuedPerKey, 1_000, 0, 1_000_000);
  output.concurrency.defaultTimeoutMs = parseDurationMs(output.concurrency.defaultTimeoutMs, 10_000);

  output.risk.maxPrincipals = boundedInteger(output.risk.maxPrincipals, 100_000, 1, 10_000_000);
  output.risk.decayHalfLifeMs = parseDurationMs(output.risk.decayHalfLifeMs, 15 * 60_000);
  output.risk.retentionMs = parseDurationMs(output.risk.retentionMs, 24 * 60 * 60_000);
  output.risk.challengeAt = boundedNumber(output.risk.challengeAt, profile.risk.challengeAt, 0, 100);
  output.risk.denyAt = boundedNumber(output.risk.denyAt, profile.risk.denyAt, output.risk.challengeAt, 100);
  output.risk.quarantineAt = boundedNumber(output.risk.quarantineAt, profile.risk.quarantineAt, output.risk.denyAt, 100);

  output.threat.windowMs = parseDurationMs(output.threat.windowMs, 10 * 60_000);
  output.threat.maxSignals = boundedInteger(output.threat.maxSignals, 100_000, 1, 10_000_000);

  output.incidents.maxItems = boundedInteger(output.incidents.maxItems, 100_000, 1, 10_000_000);
  output.incidents.actionTimeoutMs = parseDurationMs(output.incidents.actionTimeoutMs, 15_000);
  output.quarantine.defaultTtlMs = parseDurationMs(output.quarantine.defaultTtlMs, 60 * 60_000);
  output.quarantine.maxItems = boundedInteger(output.quarantine.maxItems, 100_000, 1, 10_000_000);
  output.quarantine.maxListLimit = boundedInteger(output.quarantine.maxListLimit, 10_000, 1, 100_000);

  output.cluster.maxBytes = parseBytes(output.cluster.maxBytes, 256 * 1024);
  output.cluster.clockSkewMs = parseDurationMs(output.cluster.clockSkewMs, 30_000);
  output.cluster.nonceTtlMs = parseDurationMs(output.cluster.nonceTtlMs, 120_000);
  output.cluster.maxNonces = boundedInteger(output.cluster.maxNonces, 100_000, 1, 10_000_000);

  output.keys.discoverOnBoot = output.keys.discoverOnBoot === true;
  output.keys.warnBeforeExpiryMs = parseDurationMs(output.keys.warnBeforeExpiryMs, 14 * 24 * 60 * 60_000);
  output.keys.maxReferences = boundedInteger(output.keys.maxReferences, 10_000, 1, 1_000_000);
  output.keys.references = Array.isArray(output.keys.references) ? output.keys.references.map((entry) => ({ ...entry })) : [];

  output.metrics.maxSeries = boundedInteger(output.metrics.maxSeries, 4_096, 64, 1_000_000);
  output.metrics.historyLimit = boundedInteger(output.metrics.historyLimit, 512, 0, 1_000_000);
  output.health.timeoutMs = parseDurationMs(output.health.timeoutMs, 5_000);

  output.attestation.ttlMs = parseDurationMs(output.attestation.ttlMs, 15 * 60_000);
  output.attestation.maxTtlMs = Math.max(output.attestation.ttlMs, parseDurationMs(output.attestation.maxTtlMs, 24 * 60 * 60_000));
  output.attestation.clockSkewMs = parseDurationMs(output.attestation.clockSkewMs, 30_000);
  output.flightRecorder.maxItems = boundedInteger(output.flightRecorder.maxItems, 1_000, 1, 1_000_000);
  output.flightRecorder.maxBytes = parseBytes(output.flightRecorder.maxBytes, 8 * 1024 * 1024);

  output.limits.maxContextBytes = parseBytes(output.limits.maxContextBytes, 128 * 1024);
  output.limits.maxEventBytes = parseBytes(output.limits.maxEventBytes, 256 * 1024);
  output.limits.maxEvidenceBytes = parseBytes(output.limits.maxEvidenceBytes, 512 * 1024);
  output.limits.maxPolicyCount = boundedInteger(output.limits.maxPolicyCount, 10_000, 1, 1_000_000);
  output.limits.maxCapabilityCount = boundedInteger(output.limits.maxCapabilityCount, 1_000, 1, 100_000);
  output.limits.maxIncidentActions = boundedInteger(output.limits.maxIncidentActions, 100, 1, 10_000);

  for (const [path, allowed] of Object.entries(ENUMS)) {
    const value = deepGet(output, path);
    if (!allowed.has(value)) throw new SecurityConfigurationError(`Invalid security configuration value for '${path}': ${value}`, { code: 'SECURITY_CONFIGURATION_ENUM', details: { path, value, allowed: [...allowed] } });
  }

  if (profile.cluster.signed && output.cluster.enabled && !output.cluster.key) {
    if (profile.cluster.failClosed) throw new SecurityConfigurationError('Security cluster bridge requires SECURITY_CLUSTER_KEY in this profile.', { code: 'SECURITY_CLUSTER_KEY_REQUIRED' });
  }
  if (profile.audit.chain && output.audit.enabled && output.audit.chain.enabled && !output.audit.chain.key) {
    if (profile.audit.failClosed) throw new SecurityConfigurationError('Tamper-evident security audit requires SECURITY_AUDIT_CHAIN_KEY in this profile.', { code: 'SECURITY_AUDIT_KEY_REQUIRED' });
  }
  return output;
}

function stringArray(value) {
  if (!Array.isArray(value)) return [];
  return value.map((entry) => String(entry).trim()).filter(Boolean);
}

function structuredCloneSafe(value) {
  if (typeof structuredClone === 'function') return structuredClone(value);
  return JSON.parse(JSON.stringify(value));
}

export default SecurityConfiguration;
