'use strict';

import { performance } from 'node:perf_hooks';
import { readFile, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { SecurityConfigurationError } from '../support/errors.js';
import { redact } from '../support/safe.js';

class SecurityCommand {
  constructor(app = null) {
    this.app = app;
    this.signature = this.constructor.command?.signature || this.constructor.command?.name;
    this.description = this.constructor.command?.description || '';
  }
  security() {
    const value = resolve(this.app, 'security') || resolve(this.app, 'security.manager');
    if (!value) throw new SecurityConfigurationError('RawNode Security is not registered.', { code: 'SECURITY_MANAGER_UNAVAILABLE' });
    return value;
  }
}

export class SecurityDoctorCommand extends SecurityCommand {
  static command = { name: 'security:doctor', signature: 'security:doctor {--refresh} {--no-surface} {--no-keys}', description: 'Run the complete RawNode security doctor and return a deployment-safe report.', boot: 'application', requires: ['security'] };
  async handle(options = {}) { return await this.security().doctor({ refresh: bool(options.refresh, true), surface: !bool(options.noSurface ?? options['no-surface']), keys: !bool(options.noKeys ?? options['no-keys']) }); }
}

export class SecurityPostureCommand extends SecurityCommand {
  static command = { name: 'security:posture', signature: 'security:posture {--refresh} {--assert}', description: 'Inspect the whole-application security posture and optionally fail below the active baseline.', boot: 'application', requires: ['security'] };
  async handle(options = {}) { const manager = this.security(); const report = await manager.posture({ refresh: bool(options.refresh, true) }); if (bool(options.assert)) manager.postureEngine.assert(report); return report; }
}

export class SecuritySurfaceCommand extends SecurityCommand {
  static command = { name: 'security:surface', signature: 'security:surface', description: 'Inspect routes, middleware, listeners, providers, and security-tagged services.', boot: 'application', requires: ['security'] };
  async handle(options = {}) { return await this.security().surface(options); }
}

export class SecurityCapabilitiesCommand extends SecurityCommand {
  static command = { name: 'security:capabilities', signature: 'security:capabilities {--probe}', description: 'List or actively probe every registered module security capability.', boot: 'application', requires: ['security'] };
  async handle(options = {}) { const manager = this.security(); return bool(options.probe) ? await manager.capabilities.probeAll({}, options) : manager.capabilities.snapshot(); }
}

export class SecurityPoliciesCommand extends SecurityCommand {
  static command = { name: 'security:policies', signature: 'security:policies', description: 'List policy definitions, compiled-plan state, and global policy order.', boot: 'application', requires: ['security'] };
  async handle() { const security = this.security(); return { registry: security.policies.snapshot(), compiler: security.compiler.snapshot(), globalPolicies: [...security.globalPolicies], plans: [...security.plans.entries()].map(([name, plan]) => ({ name, plan: plan.toJSON() })) }; }
}

export class SecurityKeysCommand extends SecurityCommand {
  static command = { name: 'security:keys', signature: 'security:keys {--refresh}', description: 'Inspect key purpose separation, strength, rotation metadata, and expiry without exposing secrets.', boot: 'application', requires: ['security'] };
  async handle(options = {}) { return await this.security().keys.inspect({ refresh: bool(options.refresh, true) }); }
}

export class SecurityKeyRotateCommand extends SecurityCommand {
  static command = { name: 'security:key:rotate', signature: 'security:key:rotate {id} {--apply}', description: 'Run a registered domain-owned key rotation handler.', boot: 'application', requires: ['security'], destructive: true };
  async handle(id, options = {}) { ({ id, options } = positional(id, options)); if (!id) throw new Error('A key reference id is required.'); if (!bool(options.apply)) return { ok: true, dryRun: true, id, reference: this.security().keys.get(id)?.toJSON?.() || this.security().keys.get(id) || null }; return await this.security().keys.rotate(id, options); }
}

export class SecurityIncidentsCommand extends SecurityCommand {
  static command = { name: 'security:incidents', signature: 'security:incidents {--status=*} {--tenant=} {--limit=100}', description: 'List active or historical security incidents.', boot: 'application', requires: ['security'] };
  async handle(options = {}) { return (await this.security().incidents.list({ status: list(options.status), tenantId: options.tenant || options.tenantId, severity: options.severity, limit: integer(options.limit, 100) })).map((entry) => entry.toJSON?.() || entry); }
}

export class SecurityIncidentCreateCommand extends SecurityCommand {
  static command = { name: 'security:incident:create', signature: 'security:incident:create {title} {--code=} {--severity=high} {--tenant=} {--contain}', description: 'Create a redacted, auditable security incident.', boot: 'application', requires: ['security'], destructive: true };
  async handle(title, options = {}) { ({ id: title, options } = positional(title, options)); if (!title) throw new Error('Incident title is required.'); const value = await this.security().incident({ title, code: options.code || 'SECURITY_MANUAL_INCIDENT', severity: options.severity || 'high', tenantId: options.tenant || null, description: options.description || null, indicators: json(options.indicators, []), scope: json(options.scope, {}) }, { contain: bool(options.contain), actor: commandActor(options) }); return value.toJSON(); }
}

export class SecurityIncidentAcknowledgeCommand extends SecurityCommand {
  static command = { name: 'security:incident:acknowledge', signature: 'security:incident:acknowledge {id} {--note=}', description: 'Acknowledge a security incident.', boot: 'application', requires: ['security'], destructive: true };
  async handle(id, options = {}) { ({ id, options } = positional(id, options)); const value = await this.security().incidents.acknowledge(required(id), { note: options.note, actor: commandActor(options) }); return value.toJSON(); }
}

export class SecurityIncidentContainCommand extends SecurityCommand {
  static command = { name: 'security:incident:contain', signature: 'security:incident:contain {id} {--require-all}', description: 'Coordinate cross-module containment for a security incident.', boot: 'application', requires: ['security'], destructive: true };
  async handle(id, options = {}) { ({ id, options } = positional(id, options)); const value = await this.security().contain(required(id), { requireAll: bool(options.requireAll ?? options['require-all']), actor: commandActor(options) }); return value.toJSON(); }
}

export class SecurityIncidentResolveCommand extends SecurityCommand {
  static command = { name: 'security:incident:resolve', signature: 'security:incident:resolve {id} {--resolution=}', description: 'Resolve a contained security incident.', boot: 'application', requires: ['security'], destructive: true };
  async handle(id, options = {}) { ({ id, options } = positional(id, options)); const value = await this.security().incidents.resolve(required(id), { resolution: options.resolution, actor: commandActor(options) }); return value.toJSON(); }
}

export class SecurityQuarantineListCommand extends SecurityCommand {
  static command = { name: 'security:quarantine:list', signature: 'security:quarantine:list {--type=} {--tenant=}', description: 'List current quarantines without exposing raw identifiers.', boot: 'application', requires: ['security'] };
  async handle(options = {}) { return redact(await this.security().quarantine.list({ type: options.type, tenantId: options.tenant, limit: integer(options.limit, 100) })); }
}

export class SecurityQuarantineAddCommand extends SecurityCommand {
  static command = { name: 'security:quarantine:add', signature: 'security:quarantine:add {type} {value} {--ttl=1h} {--reason=} {--tenant=}', description: 'Quarantine an IP, subject, device, token, session, tenant, or connection.', boot: 'application', requires: ['security'], destructive: true };
  async handle(type, value, options = {}) { const normalized = positional2(type, value, options); type = normalized.first; value = normalized.second; options = normalized.options; if (!type || !value) throw new Error('Quarantine type and value are required.'); return await this.security().quarantine.quarantine(type, value, { ttlMs: duration(options.ttl, undefined), reason: options.reason || 'manual', tenantId: options.tenant || null, severity: options.severity || 'high' }); }
}

export class SecurityQuarantineReleaseCommand extends SecurityCommand {
  static command = { name: 'security:quarantine:release', signature: 'security:quarantine:release {type} {value} {--tenant=}', description: 'Release a quarantine record.', boot: 'application', requires: ['security'], destructive: true };
  async handle(type, value, options = {}) { const normalized = positional2(type, value, options); return { ok: await this.security().quarantine.release(required(normalized.first), required(normalized.second), { tenantId: normalized.options.tenant || null }) }; }
}

export class SecurityMetricsCommand extends SecurityCommand {
  static command = { name: 'security:metrics', signature: 'security:metrics {--prometheus}', description: 'Display bounded RawNode Security metrics.', boot: 'application', requires: ['security'] };
  async handle(options = {}) { const metrics = this.security().metrics; return bool(options.prometheus) ? metrics.prometheus() : metrics.snapshot(); }
}

export class SecurityAttestCommand extends SecurityCommand {
  static command = { name: 'security:attest', signature: 'security:attest {--no-surface}', description: 'Issue a signed, short-lived deployment security attestation.', boot: 'application', requires: ['security'] };
  async handle(options = {}) { return await this.security().attest({ surface: !bool(options.noSurface ?? options['no-surface']), deployment: { release: options.release || process.env.APP_VERSION || null, node: process.versions.node, pid: process.pid } }); }
}

export class SecurityStudioSnapshotCommand extends SecurityCommand {
  static command = { name: 'security:studio:snapshot', signature: 'security:studio:snapshot', description: 'Return the complete Security Studio control-plane snapshot.', boot: 'application', requires: ['security'] };
  async handle(options = {}) { return await this.security().studio.snapshot(options); }
}

export class SecurityBenchmarkCommand extends SecurityCommand {
  static command = { name: 'security:bench', signature: 'security:bench {--iterations=10000}', description: 'Benchmark compiled policy decisions without network I/O.', boot: 'application', requires: ['security'] };
  async handle(options = {}) {
    const security = this.security();
    const iterations = Math.max(1, integer(options.iterations, 10_000));
    const context = await security.context({ operation: 'security.benchmark', actor: { id: 'benchmark' }, subject: { id: 'benchmark' }, assurance: { authenticated: true, secureTransport: true }, network: { ip: '127.0.0.1' } });
    const plan = security.define('__security_benchmark__', ['authenticated'], { cache: true });
    for (let index = 0; index < Math.min(iterations, 1_000); index++) await plan.evaluate('security.benchmark', context, { manager: security });
    const started = performance.now();
    for (let index = 0; index < iterations; index++) await plan.evaluate('security.benchmark', context, { manager: security });
    const elapsedMs = performance.now() - started;
    return { iterations, elapsedMs, decisionsPerSecond: iterations / (elapsedMs / 1_000), averageMicroseconds: (elapsedMs * 1_000) / iterations, node: process.versions.node };
  }
}


export class SecurityHealthCommand extends SecurityCommand {
  static command = { name: 'security:health', signature: 'security:health {--refresh}', description: 'Inspect RawNode Security liveness, readiness, posture, and component health.', boot: 'application', requires: ['security'] };
  async handle(options = {}) { return await this.security().health({ refresh: bool(options.refresh) }); }
}

export class SecurityConfigCommand extends SecurityCommand {
  static command = { name: 'security:config', signature: 'security:config', description: 'Display the normalized, redacted RawNode Security configuration and active profile.', boot: 'application', requires: ['security'] };
  async handle() { const security = this.security(); return { profile: security.profile, configuration: security.configuration.toJSON() }; }
}

export class SecurityControlsCommand extends SecurityCommand {
  static command = { name: 'security:controls', signature: 'security:controls {--evidence} {--probe}', description: 'List RawNode security controls and optionally map live capability evidence.', boot: 'application', requires: ['security'] };
  async handle(options = {}) {
    const security = this.security();
    if (!bool(options.evidence)) return security.controls();
    const capabilityReport = bool(options.probe) || !security.capabilities.lastProbe
      ? await security.capabilities.probeAll({}, options)
      : security.capabilities.lastProbe;
    return security.controls({ evidence: true, capabilityReport });
  }
}

export class SecurityIncidentShowCommand extends SecurityCommand {
  static command = { name: 'security:incident:show', signature: 'security:incident:show {id}', description: 'Show one security incident, including its bounded timeline and containment results.', boot: 'application', requires: ['security'] };
  async handle(id, options = {}) { ({ id } = positional(id, options)); const value = await this.security().incidents.required(required(id)); return value.toJSON?.() || value; }
}

export class SecurityAuditVerifyCommand extends SecurityCommand {
  static command = { name: 'security:audit:verify', signature: 'security:audit:verify {file?} {--limit=} {--stop-on-first} {--stream=}', description: 'Stream-verify the security audit hash chain without loading the audit log into memory.', boot: 'application', requires: ['security'] };
  async handle(file = null, options = {}) {
    ({ id: file, options } = positional(file, options));
    return await this.security().verifyAudit(file || null, {
      limit: integer(options.limit, undefined),
      stopOnFirst: bool(options.stopOnFirst ?? options['stop-on-first']),
      stream: options.stream,
      previousHash: options.previousHash ?? options['previous-hash'],
      sequence: integer(options.sequence, undefined),
      signal: options.signal,
    });
  }
}

export class SecurityFlightCommand extends SecurityCommand {
  static command = { name: 'security:flight', signature: 'security:flight {--limit=100}', description: 'Display the bounded, redacted in-process security flight recorder.', boot: 'application', requires: ['security'] };
  async handle(options = {}) { const recorder = this.security().recorder; return { ...recorder.snapshot(), recent: recorder.recent(Math.max(0, integer(options.limit, 100))) }; }
}

export class SecurityFlightClearCommand extends SecurityCommand {
  static command = { name: 'security:flight:clear', signature: 'security:flight:clear {--apply}', description: 'Clear the in-process security flight recorder.', boot: 'application', requires: ['security'], destructive: true };
  async handle(options = {}) { if (!bool(options.apply)) return { ok: true, dryRun: true, items: this.security().recorder.snapshot().items }; return { ok: true, cleared: this.security().recorder.clear() }; }
}

export class SecurityAttestVerifyCommand extends SecurityCommand {
  static command = { name: 'security:attest:verify', signature: 'security:attest:verify {file} {--issuer=} {--environment=} {--key-id=}', description: 'Verify a signed deployment security attestation inside the application root.', boot: 'application', requires: ['security'] };
  async handle(file, options = {}) {
    ({ id: file, options } = positional(file, options));
    const attestation = await readJsonWithinRoot(this.app, required(file), 2 * 1024 * 1024);
    return this.security().verifyAttestation(attestation, {
      issuer: options.issuer,
      environment: options.environment,
      keyId: options.keyId ?? options['key-id'],
    });
  }
}

export const SECURITY_COMMANDS = Object.freeze([
  SecurityDoctorCommand,
  SecurityHealthCommand,
  SecurityConfigCommand,
  SecurityControlsCommand,
  SecurityPostureCommand,
  SecuritySurfaceCommand,
  SecurityCapabilitiesCommand,
  SecurityPoliciesCommand,
  SecurityKeysCommand,
  SecurityKeyRotateCommand,
  SecurityIncidentsCommand,
  SecurityIncidentShowCommand,
  SecurityIncidentCreateCommand,
  SecurityIncidentAcknowledgeCommand,
  SecurityIncidentContainCommand,
  SecurityIncidentResolveCommand,
  SecurityQuarantineListCommand,
  SecurityQuarantineAddCommand,
  SecurityQuarantineReleaseCommand,
  SecurityMetricsCommand,
  SecurityAuditVerifyCommand,
  SecurityFlightCommand,
  SecurityFlightClearCommand,
  SecurityAttestCommand,
  SecurityAttestVerifyCommand,
  SecurityStudioSnapshotCommand,
  SecurityBenchmarkCommand,
]);

function resolve(app, key) { try { return app?.resolve?.(key) ?? app?.container?.resolve?.(key) ?? null; } catch { return null; } }
function bool(value, fallback = false) { if (value === true || value === false) return value; if (value == null || value === '') return fallback; return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase()); }
function integer(value, fallback) { const number = Number(value); return Number.isSafeInteger(number) ? number : fallback; }
function list(value) { if (value == null || value === '') return undefined; return Array.isArray(value) ? value : String(value).split(',').map((entry) => entry.trim()).filter(Boolean); }
function json(value, fallback) { if (value == null || value === '') return fallback; if (typeof value === 'object') return value; try { return JSON.parse(String(value)); } catch { return fallback; } }
function duration(value, fallback) { if (value == null || value === '') return fallback; if (Number.isFinite(Number(value))) return Number(value); const match = String(value).trim().match(/^(\d+(?:\.\d+)?)(ms|s|m|h|d)$/i); if (!match) return fallback; const unit = match[2].toLowerCase(); return Number(match[1]) * ({ ms: 1, s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000 }[unit]); }
function required(value) { if (value == null || value === '') throw new Error('A required command argument is missing.'); return String(value); }
function commandActor(options) { return { id: options.actor || process.env.USER || 'console', type: 'console', correlationId: options.correlationId || options['correlation-id'] || null }; }
function positional(id, options) { if (id && typeof id === 'object' && !Array.isArray(id)) return { id: id.id || id.title || id.key || id.args?.[0], options: { ...id, ...(options || {}) } }; return { id, options: options && typeof options === 'object' ? options : {} }; }
function positional2(first, second, options) { if (first && typeof first === 'object' && !Array.isArray(first)) return { first: first.type || first.args?.[0], second: first.value || first.args?.[1], options: { ...first, ...(second && typeof second === 'object' ? second : {}), ...(options || {}) } }; return { first, second, options: options && typeof options === 'object' ? options : {} }; }


async function readJsonWithinRoot(app, file, maxBytes) {
  const root = path.resolve(app?.rootPath || app?.basePath || process.cwd());
  const requested = path.resolve(root, String(file));
  assertInside(root, requested);
  const canonical = await realpath(requested);
  assertInside(root, canonical);
  const information = await stat(canonical);
  if (!information.isFile()) throw new TypeError('Security command JSON input must be a regular file.');
  if (information.size > maxBytes) throw new TypeError(`Security command JSON input exceeds ${maxBytes} bytes.`);
  const source = await readFile(canonical, 'utf8');
  return JSON.parse(source);
}
function assertInside(root, candidate) { const relative = path.relative(root, candidate); if (relative.startsWith('..') || path.isAbsolute(relative)) throw new TypeError('Security command file must remain inside the application root.'); }

export default SECURITY_COMMANDS;
