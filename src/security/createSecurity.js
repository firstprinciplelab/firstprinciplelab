'use strict';

import { SecurityConfiguration } from './configuration/SecurityConfiguration.js';
import { SecurityManager } from './SecurityManager.js';
import { SecurityCapabilityRegistry } from './capabilities/SecurityCapabilityRegistry.js';
import { registerBuiltInCapabilities } from './capabilities/BuiltInCapabilities.js';
import { SecurityContextFactory } from './context/SecurityContextFactory.js';
import { SecurityPolicyRegistry } from './policy/SecurityPolicyRegistry.js';
import { SecurityPolicyCompiler } from './policy/SecurityPolicyCompiler.js';
import { registerBuiltInPolicies } from './policy/BuiltInPolicies.js';
import { SecurityControlCatalog } from './posture/SecurityControlCatalog.js';
import { SecurityPostureEngine } from './posture/SecurityPostureEngine.js';
import { SecurityDoctor } from './posture/SecurityDoctor.js';
import { SecuritySurfaceScanner } from './posture/SecuritySurfaceScanner.js';
import { DeploymentAttestor } from './posture/DeploymentAttestor.js';
import { SecurityAudit } from './audit/SecurityAudit.js';
import { SecurityEventBridge } from './audit/SecurityEventBridge.js';
import { SecurityAuditVerifier } from './audit/SecurityAuditVerifier.js';
import { SecurityRedactor } from './audit/SecurityRedactor.js';
import { TamperEvidentAuditChain } from './audit/TamperEvidentAuditChain.js';
import { MemoryAuditSink } from './audit/sinks/MemoryAuditSink.js';
import { LoggerAuditSink } from './audit/sinks/LoggerAuditSink.js';
import { EventBusAuditSink } from './audit/sinks/EventBusAuditSink.js';
import { RawMongoAuditSink } from './audit/sinks/RawMongoAuditSink.js';
import { JsonlAuditSink } from './audit/sinks/JsonlAuditSink.js';
import { MemoryAdmissionStore } from './admission/MemoryAdmissionStore.js';
import { RedisAdmissionStore } from './admission/RedisAdmissionStore.js';
import { SecurityAdmissionManager } from './admission/SecurityAdmissionManager.js';
import { SecurityConcurrencyGate } from './admission/SecurityConcurrencyGate.js';
import { SecurityRiskEngine } from './risk/SecurityRiskEngine.js';
import { SecurityThreatDetector } from './risk/SecurityThreatDetector.js';
import { MemoryQuarantineStore } from './quarantine/MemoryQuarantineStore.js';
import { RedisQuarantineStore } from './quarantine/RedisQuarantineStore.js';
import { RawMongoQuarantineStore } from './quarantine/RawMongoQuarantineStore.js';
import { SecurityQuarantineRegistry } from './quarantine/SecurityQuarantineRegistry.js';
import { MemoryIncidentStore } from './incidents/MemoryIncidentStore.js';
import { RawMongoIncidentStore } from './incidents/RawMongoIncidentStore.js';
import { SecurityIncidentCoordinator } from './incidents/SecurityIncidentCoordinator.js';
import { SecurityKeyCoordinator } from './keys/SecurityKeyCoordinator.js';
import { SecurityClusterBridge } from './cluster/SecurityClusterBridge.js';
import { SecurityMetrics } from './observability/SecurityMetrics.js';
import { SecurityFlightRecorder } from './observability/SecurityFlightRecorder.js';
import { SecurityHealth } from './observability/SecurityHealth.js';
import { SecurityStudioManager } from './studio/SecurityStudioManager.js';
import { deepMerge, parseBytes, parseDurationMs, safeResolve } from './support/safe.js';

/**
 * Compose a complete RawNode Security runtime without starting listeners,
 * subscribers, timers, or background work. Lifecycle activation remains an
 * explicit `await security.start()` operation owned by the provider/bootstrapper.
 */
export function createSecurity(options = {}) {
  const app = options.app || null;
  const configuration = options.configuration instanceof SecurityConfiguration
    ? options.configuration
    : new SecurityConfiguration(options.configuration || options.config || {});
  const profile = configuration.profile;
  const get = (key, fallback) => configuration.get(key, fallback);
  const root = options.root || app?.rootPath || app?.basePath || process.cwd();
  const logger = options.logger || firstService(app, ['logger', 'log']) || console;
  const events = options.events || firstService(app, ['events', 'event.dispatcher', 'event.bus']);
  const redis = options.redis || resolveBinding(app, get('admission.binding') || get('cluster.binding') || get('quarantine.binding')) || firstService(app, ['redis', 'redis.client', 'cache.redis']);
  const database = options.database || resolveBinding(app, get('incidents.binding')) || firstService(app, ['database', 'db', 'rawmongo', 'mongo']);

  const metrics = options.metrics || new SecurityMetrics({
    enabled: get('metrics.enabled', true),
    prefix: get('metrics.prefix', 'rawnode_security'),
    maxSeries: get('metrics.maxSeries', 4_096),
    historyLimit: get('metrics.historyLimit', 512),
  });
  const recorder = options.recorder || new SecurityFlightRecorder({
    enabled: get('flightRecorder.enabled', true),
    maxItems: get('flightRecorder.maxItems', 1_000),
    maxBytes: parseBytes(get('flightRecorder.maxBytes', 8 * 1024 * 1024), 8 * 1024 * 1024),
  });

  const cluster = options.cluster || new SecurityClusterBridge({
    enabled: get('cluster.enabled', false),
    client: redis,
    events,
    channel: get('cluster.channel'),
    namespace: get('cluster.namespace'),
    key: get('cluster.key'),
    signed: get('cluster.signed', profile.cluster.signed),
    failClosed: get('cluster.failClosed', profile.cluster.failClosed),
    maxBytes: get('cluster.maxBytes'),
    clockSkewMs: get('cluster.clockSkewMs'),
    nonceTtlMs: get('cluster.nonceTtlMs'),
    maxNonces: get('cluster.maxNonces'),
  });

  const auditSinks = options.auditSinks || createAuditSinks({ app, root, logger, events, database, configuration });
  const audit = options.audit || new SecurityAudit({
    enabled: get('audit.enabled', true),
    required: get('audit.required', profile.audit.required),
    failClosed: get('audit.failClosed', profile.audit.failClosed),
    queueMaxItems: get('audit.queueMaxItems'),
    queueMaxBytes: get('audit.queueMaxBytes'),
    batchSize: get('audit.batchSize'),
    flushIntervalMs: get('audit.flushIntervalMs'),
    flushTimeoutMs: get('audit.flushTimeoutMs'),
    overflow: get('audit.overflow'),
    flushOnCritical: get('audit.flushOnCritical', true),
    redactor: new SecurityRedactor({ ...get('audit.redaction', {}), fingerprintKey: get('context.fingerprintKey') || get('keys.fingerprintKey') }),
    chain: get('audit.chain.enabled', true)
      ? new TamperEvidentAuditChain({ key: get('audit.chain.key'), stream: get('audit.chain.stream', 'application') })
      : { enabled: false },
    sinks: auditSinks,
  });

  const auditVerifier = options.auditVerifier || new SecurityAuditVerifier({
    root,
    key: get('audit.chain.key'),
    stream: get('audit.chain.stream', 'application'),
    maxLineBytes: parseBytes(get('audit.maxLineBytes', 1024 * 1024), 1024 * 1024),
    maxEntries: get('audit.verifyMaxEntries', 10_000_000),
  });

  const admissionStore = options.admissionStore || createAdmissionStore(get('admission', {}), redis);
  const admission = options.admission || new SecurityAdmissionManager({
    store: admissionStore,
    enabled: get('admission.enabled', true),
    default: get('admission.default', {}),
    policies: get('admission.policies', []),
    fingerprintKey: get('context.fingerprintKey') || get('keys.fingerprintKey'),
    namespace: get('cluster.namespace', 'global'),
    metrics,
    audit,
  });
  const concurrency = options.concurrency || new SecurityConcurrencyGate(get('concurrency', {}));

  const quarantineStore = options.quarantineStore || createQuarantineStore(get('quarantine', {}), redis, database);
  const quarantine = options.quarantine || new SecurityQuarantineRegistry({
    store: quarantineStore,
    enabled: get('quarantine.enabled', true),
    defaultTtlMs: get('quarantine.defaultTtlMs'),
    fingerprintKey: get('context.fingerprintKey') || get('keys.fingerprintKey'),
    audit,
    cluster,
  });

  const capabilities = options.capabilities || new SecurityCapabilityRegistry({
    app,
    maxCapabilities: get('limits.maxCapabilityCount', 1_000),
    duplicatePolicy: 'reject',
  });
  if (get('discovery.builtIn', true)) registerBuiltInCapabilities(capabilities, app, { duplicate: 'ignore' });

  const incidentStore = options.incidentStore || createIncidentStore(get('incidents', {}), database);
  const incidents = options.incidents || new SecurityIncidentCoordinator({
    store: incidentStore,
    capabilities,
    quarantine,
    audit,
    cluster,
    metrics,
    actionTimeoutMs: get('incidents.actionTimeoutMs'),
    failFastActions: get('incidents.failFastActions', false),
    maxActions: get('limits.maxIncidentActions', 100),
  });

  const risk = options.risk || new SecurityRiskEngine({ ...get('risk', {}), fingerprintKey: get('context.fingerprintKey') || get('keys.fingerprintKey') });
  const threat = options.threat || new SecurityThreatDetector({
    ...get('threat', {}),
    incidents,
    quarantine,
    audit,
    fingerprintKey: get('context.fingerprintKey') || get('keys.fingerprintKey'),
  });
  const eventBridge = options.eventBridge || new SecurityEventBridge({
    ...get('eventBridge', {}),
    events,
    audit,
    risk,
    threat,
    metrics,
    enabled: get('eventBridge.enabled', false),
    patterns: get('eventBridge.patterns'),
    include: get('eventBridge.include', []),
    exclude: get('eventBridge.exclude'),
    maxPayloadBytes: get('eventBridge.maxPayloadBytes'),
    application: process.env.APP_NAME || 'RawNode',
    environment: get('environment'),
    fingerprintKey: get('context.fingerprintKey') || get('keys.fingerprintKey'),
    includeIdentityIds: get('context.includeIdentityIds', false),
  });

  const keys = options.keys || new SecurityKeyCoordinator({
    capabilities,
    minimumBytes: profile.keys.minimumBytes,
    requireRotationMetadata: profile.keys.requireRotationMetadata,
    duplicatePurposePolicy: profile.keys.duplicatePurposePolicy,
    warnBeforeExpiryMs: get('keys.warnBeforeExpiryMs'),
    maxReferences: get('keys.maxReferences'),
    fingerprintKey: get('keys.fingerprintKey'),
    references: internalKeyReferences(configuration),
  });

  const contextFactory = options.contextFactory || new SecurityContextFactory({
    application: process.env.APP_NAME || 'RawNode',
    environment: get('environment'),
    ...get('context', {}),
    actorResolver: options.actorResolver,
    tenantResolver: options.tenantResolver,
    tokenResolver: options.tokenResolver,
    sessionResolver: options.sessionResolver,
    deviceResolver: options.deviceResolver,
  });

  const policies = options.policies || new SecurityPolicyRegistry({
    maxPolicies: get('limits.maxPolicyCount', 10_000),
    duplicatePolicy: 'reject',
  });
  registerBuiltInPolicies(policies, { app, quarantine, admission, risk, incidents }, { duplicate: 'ignore' });
  const compiler = options.compiler || new SecurityPolicyCompiler({
    registry: policies,
    unknownPolicy: profile.policies.unknown,
    errorPolicy: profile.policies.error,
    defaultEffect: profile.policies.defaultEffect,
    maxCache: get('limits.maxPolicyCount', 10_000),
  });

  const controls = options.controls || new SecurityControlCatalog();
  const posture = options.posture || new SecurityPostureEngine({
    registry: capabilities,
    configuration,
    profile,
    keys,
    controls,
    metrics,
    cacheTtlMs: get('posture.cacheTtlMs'),
    timeoutMs: get('posture.timeoutMs'),
    concurrency: get('posture.concurrency'),
    historyLimit: get('posture.historyLimit'),
  });
  registerRuntimePostureRules(posture, { configuration, profile, audit, admission, incidents, quarantine, cluster, events, logger });
  const surface = options.surface || new SecuritySurfaceScanner({ app });
  const attestor = options.attestor || (get('attestation.enabled', true) ? new DeploymentAttestor({
    key: get('attestation.key'),
    keyId: get('attestation.keyId'),
    issuer: get('attestation.issuer') || process.env.APP_NAME || 'RawNode',
    environment: get('environment'),
    ttlMs: parseDurationMs(get('attestation.ttlMs', 15 * 60_000), 15 * 60_000),
    maxTtlMs: parseDurationMs(get('attestation.maxTtlMs', 24 * 60 * 60_000), 24 * 60 * 60_000),
    clockSkewMs: parseDurationMs(get('attestation.clockSkewMs', 30_000), 30_000),
  }) : null);

  const health = options.health || new SecurityHealth({
    posture,
    configuration,
    timeoutMs: get('health.timeoutMs'),
    requirePosture: get('health.requirePosture', true),
  });
  for (const [name, component, required] of [
    ['audit', audit, profile.audit.required],
    ['admission', admission, profile.admission.enabled],
    ['incidents', incidents, profile.incidents.enabled],
    ['quarantine', quarantine, true],
    ['cluster', cluster, profile.cluster.enabled],
  ]) health.register(name, component, { required });

  const doctor = options.doctor || new SecurityDoctor({ posture, surface, keys, health, configuration });
  const manager = options.manager || new SecurityManager({
    app,
    configuration,
    profile,
    capabilities,
    contextFactory,
    policies,
    compiler,
    posture,
    surface,
    doctor,
    audit,
    auditVerifier,
    eventBridge,
    admission,
    concurrency,
    risk,
    threat,
    quarantine,
    incidents,
    keys,
    metrics,
    health,
    recorder,
    cluster,
    attestor,
    controls,
  });
  doctor.manager = manager;
  const studio = options.studio || new SecurityStudioManager({
    security: manager,
    enabled: get('studio.enabled', profile.studio.enabled),
    mutations: get('studio.mutations', profile.studio.mutations),
    mutationToken: get('studio.mutationToken'),
  });
  manager.studio = studio;
  return manager;
}

function createAuditSinks({ root, logger, events, database, configuration }) {
  const names = new Set(configuration.get('audit.sinks', ['memory']));
  const sinks = [];
  if (names.has('logger') && logger) sinks.push(new LoggerAuditSink(logger, configuration.get('audit.logger', {})));
  if (names.has('events') && events) sinks.push(new EventBusAuditSink(events));
  if (names.has('memory')) sinks.push(new MemoryAuditSink({ maxItems: configuration.get('audit.memoryLimit', 5_000) }));
  if (names.has('rawmongo') && database) sinks.push(new RawMongoAuditSink(database, { collection: configuration.get('audit.collection', 'security_audit') }));
  if (names.has('jsonl')) sinks.push(new JsonlAuditSink({ root, file: configuration.get('audit.file', 'storage/logs/security-audit.jsonl'), syncOnFlush: configuration.get('audit.jsonlSyncOnFlush', false) }));
  return sinks;
}

function createAdmissionStore(config, redis) {
  if (config.store) return config.store;
  if (config.driver === 'redis') {
    if (!redis) {
      if (config.failClosed) throw new TypeError('Security admission requires a Redis binding.');
      return new MemoryAdmissionStore(config);
    }
    return new RedisAdmissionStore(redis, config);
  }
  return new MemoryAdmissionStore(config);
}

function createQuarantineStore(config, redis, database) {
  if (config.store) return config.store;
  if (config.driver === 'redis') {
    if (!redis) {
      if (config.failClosed) throw new TypeError('Security quarantine requires a Redis binding.');
      return new MemoryQuarantineStore(config);
    }
    return new RedisQuarantineStore(redis, config);
  }
  if (config.driver === 'rawmongo') {
    if (!database) {
      if (config.failClosed) throw new TypeError('Security quarantine requires a RawMongo database binding.');
      return new MemoryQuarantineStore(config);
    }
    return new RawMongoQuarantineStore(database, config);
  }
  return new MemoryQuarantineStore(config);
}

function createIncidentStore(config, database) {
  if (config.store) return config.store;
  if (config.driver === 'rawmongo') {
    if (!database) return new MemoryIncidentStore(config);
    return new RawMongoIncidentStore(database, config);
  }
  return new MemoryIncidentStore(config);
}

function internalKeyReferences(configuration) {
  const rows = [...configuration.get('keys.references', [])];
  for (const [id, module, purpose, path] of [
    ['security-audit-chain', 'security', 'audit-integrity', 'audit.chain.key'],
    ['security-cluster-control', 'security', 'cluster-control', 'cluster.key'],
    ['security-context-fingerprint', 'security', 'context-fingerprint', 'context.fingerprintKey'],
    ['security-attestation', 'security', 'deployment-attestation', 'attestation.key'],
  ]) {
    const secret = configuration.get(path);
    if (!secret) continue;
    rows.push({ id, module, purpose, secret, bytes: Buffer.byteLength(String(secret)), primary: true, active: true, createdAt: process.env.SECURITY_KEYS_CREATED_AT || null });
  }
  return rows;
}

function registerRuntimePostureRules(posture, runtime) {
  posture.registerRule({ id: 'security.control-plane.keys', priority: -100, evaluate: () => {
    const findings = [];
    const { configuration, profile } = runtime;
    if (profile.audit.chain && configuration.get('audit.chain.enabled') && !configuration.get('audit.chain.key')) findings.push({ code: 'SECURITY_AUDIT_CHAIN_KEY_MISSING', severity: profile.audit.failClosed ? 'critical' : 'high', title: 'Audit chaining is not keyed.', message: 'Hash chaining without an independent secret detects accidental corruption but cannot resist an attacker who can rewrite the log.', remediation: 'Set SECURITY_AUDIT_CHAIN_KEY to an independently generated, purpose-specific secret.' });
    if (configuration.get('cluster.enabled') && configuration.get('cluster.signed') && !configuration.get('cluster.key')) findings.push({ code: 'SECURITY_CLUSTER_KEY_MISSING', severity: profile.cluster.failClosed ? 'critical' : 'high', title: 'Cluster control messages are not securely signed.', remediation: 'Set SECURITY_CLUSTER_KEY on every node through the secret manager.' });
    if (!configuration.get('context.fingerprintKey')) findings.push({ code: 'SECURITY_FINGERPRINT_KEY_MISSING', severity: profile.failClosed ? 'high' : 'medium', title: 'Security identifiers use unkeyed fingerprints.', remediation: 'Set SECURITY_CONTEXT_FINGERPRINT_KEY so IP, token, and device fingerprints cannot be precomputed.' });
    return findings;
  }});
  posture.registerRule({ id: 'security.control-plane.distribution', priority: -90, evaluate: () => {
    const findings = [];
    if (runtime.profile.admission.distributedRequired && runtime.admission.store?.distributed !== true) findings.push({ code: 'SECURITY_ADMISSION_NOT_DISTRIBUTED', severity: 'critical', title: 'Admission control is process-local in a profile that requires cluster-wide budgets.', remediation: 'Set SECURITY_ADMISSION_DRIVER=redis and connect RawNode Redis.' });
    if (runtime.profile.incidents.distributedRequired && runtime.incidents.store?.distributed !== true) findings.push({ code: 'SECURITY_INCIDENT_STORE_NOT_DISTRIBUTED', severity: 'critical', title: 'Incident state is process-local in a profile that requires shared containment state.', remediation: 'Set SECURITY_INCIDENT_DRIVER=rawmongo and run the security migrations.' });
    if (runtime.profile.cluster.enabled && !runtime.configuration.get('cluster.enabled')) findings.push({ code: 'SECURITY_CLUSTER_BRIDGE_DISABLED', severity: 'critical', title: 'The active security profile requires the cluster control bridge.', remediation: 'Enable SECURITY_CLUSTER_ENABLED and provide a signed cluster key.' });
    return findings;
  }});
  posture.registerRule({ id: 'security.control-plane.studio', priority: -80, evaluate: () => {
    const findings = [];
    if (runtime.configuration.get('studio.enabled') && runtime.configuration.get('studio.mutations') && !runtime.configuration.get('studio.mutationToken')) findings.push({ code: 'SECURITY_STUDIO_MUTATION_TOKEN_MISSING', severity: 'critical', title: 'Security Studio mutations are enabled without a mutation token.', remediation: 'Set SECURITY_STUDIO_MUTATION_TOKEN and protect Studio routes with authentication, authorization, local-network, and recent-authentication policies.' });
    if (runtime.configuration.get('studio.internalRoutes') && !runtime.configuration.get('studio.enabled')) findings.push({ code: 'SECURITY_STUDIO_ROUTE_DRIFT', severity: 'medium', title: 'Security Studio routes are enabled while Studio is disabled.' });
    return findings;
  }});
  posture.registerRule({ id: 'security.control-plane.audit-sinks', priority: -70, evaluate: () => {
    const sinks = runtime.audit.sinks || [];
    if (runtime.profile.audit.required && !sinks.length) return { code: 'SECURITY_AUDIT_SINK_MISSING', severity: 'critical', title: 'No required security audit sink is configured.', remediation: 'Configure logger, event, JSONL, or RawMongo security audit delivery.' };
    return [];
  }});
}

function firstService(app, keys) {
  for (const key of keys) {
    const value = safeResolve(app, key, null);
    if (value != null) return value;
  }
  return null;
}

function resolveBinding(app, binding) { return binding ? safeResolve(app, binding, null) : null; }

export default createSecurity;
