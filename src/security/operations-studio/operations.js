'use strict';

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  actorId,
  cloneSafe,
  hmacSha256,
  isPlainObject,
  parseBoolean,
  parseJson,
  readJson,
  redact,
  resolveInside,
  rootOf,
  safeEqualHex,
  sha256,
  stableStringify,
  writeAtomic,
} from './support.js';
import { SecurityOperationDefinition } from './contracts.js';

export class SecurityStudioOperationError extends Error {
  constructor(message, code, details = {}) {
    super(message);
    this.name = 'SecurityStudioOperationError';
    this.code = code;
    this.details = redact(details);
  }
}

function runtimeSummary(security) {
  return {
    profile: security?.profile?.name || security?.profile || security?.configuration?.profile || null,
    capabilityRevision: security?.capabilities?.revision ?? security?.capabilityRegistry?.revision ?? null,
    policyRevision: security?.policies?.revision ?? security?.policyRegistry?.revision ?? null,
    keyRevision: security?.keys?.revision ?? security?.keyCoordinator?.revision ?? null,
    incidentRevision: security?.incidents?.revision ?? security?.incidentCoordinator?.revision ?? null,
    quarantineRevision: security?.quarantine?.revision ?? security?.quarantineRegistry?.revision ?? null,
    postureFingerprint:
      security?.postureEngine?.lastReport?.fingerprint
      || security?.posture?.lastReport?.fingerprint
      || security?.postureEngine?.lastReport?.checkedAt
      || null,
  };
}

export class SecurityOperationGuard {
  constructor(options = {}) {
    this.resolveSecurity = typeof options.security === 'function'
      ? options.security
      : () => options.security || null;
    this.environment = String(options.environment || process.env.APP_ENV || process.env.NODE_ENV || 'development').toLowerCase();
    this.profile = String(options.profile || process.env.SECURITY_STUDIO_PROFILE || process.env.SECURITY_PROFILE || 'enterprise').toLowerCase();
    const strict = ['production', 'strict', 'fips'].includes(this.profile) || this.environment === 'production';
    this.requireActor = options.requireActor !== false;
    this.requireReason = options.requireReason !== false;
    this.requireMfa = options.requireMfa ?? strict;
    this.requireRecentAuthentication = options.requireRecentAuthentication ?? strict;
    this.requireTwoPerson = options.requireTwoPerson ?? strict;
    this.requirePlanInput = options.requirePlanInput ?? strict;
    this.enforceAuthorization = options.enforceAuthorization ?? strict;
    this.maxPlanAgeMs = Math.max(1_000, Number(options.maxPlanAgeMs) || 15 * 60_000);
    this.signingKey = options.signingKey || process.env.SECURITY_STUDIO_OPERATION_HMAC_KEY || null;
  }

  security() { return this.resolveSecurity?.() || null; }
  fingerprint() { return sha256(stableStringify(runtimeSummary(this.security()))); }

  createPlan(definition, input = {}, options = {}) {
    const operation = typeof definition?.describe === 'function' ? definition.describe() : definition;
    const now = Date.now();
    const payload = {
      schemaVersion: 1,
      id: crypto.randomUUID(),
      nonce: crypto.randomBytes(16).toString('hex'),
      operation: operation.id,
      destructive: operation.destructive === true,
      approval: operation.approval || 'none',
      input: redact(cloneSafe(input || {})),
      actor: {
        id: actorId(options.actor),
        type: String(options.actor?.type || 'console'),
      },
      reason: options.reason == null ? null : String(options.reason).trim(),
      baseFingerprint: String(options.baseFingerprint || this.fingerprint()),
      createdAt: now,
      expiresAt: now + Math.min(this.maxPlanAgeMs, Math.max(1_000, Number(options.ttlMs) || this.maxPlanAgeMs)),
      metadata: redact(options.metadata || {}),
    };
    const plan = { ...payload, digest: sha256(stableStringify(payload)) };
    if (this.signingKey) plan.signature = hmacSha256(this.signingKey, stableStringify(plan));
    return Object.freeze(plan);
  }

  verifySignature(plan) {
    if (!this.signingKey) return { ok: true, required: false };
    if (!plan?.signature) return { ok: false, required: true, reason: 'missing-signature' };
    const unsigned = { ...plan };
    const signature = unsigned.signature;
    delete unsigned.signature;
    const expected = hmacSha256(this.signingKey, stableStringify(unsigned));
    return { ok: safeEqualHex(signature, expected), required: true };
  }

  async authorize(definition, plan, options = {}) {
    const operation = typeof definition?.describe === 'function' ? definition.describe() : definition;
    if (operation.requiresApply && options.apply !== true) {
      throw new SecurityStudioOperationError(`Security operation [${operation.id}] requires --apply.`, 'SECURITY_OPERATION_APPLY_REQUIRED');
    }
    if ((operation.requiresReason || this.requireReason) && !String(plan.reason || options.reason || '').trim()) {
      throw new SecurityStudioOperationError(`Security operation [${operation.id}] requires a reason.`, 'SECURITY_OPERATION_REASON_REQUIRED');
    }
    if (options.remote === true && operation.remoteAllowed !== true) {
      throw new SecurityStudioOperationError(`Remote execution of [${operation.id}] is denied.`, 'SECURITY_OPERATION_REMOTE_DENIED');
    }
    const actor = actorId(options.actor || plan.actor);
    if (this.requireActor && !actor) {
      throw new SecurityStudioOperationError(`Security operation [${operation.id}] requires an actor.`, 'SECURITY_OPERATION_ACTOR_REQUIRED');
    }
    if (Date.now() > Number(plan.expiresAt)) {
      throw new SecurityStudioOperationError(`Security operation plan [${plan.id}] has expired.`, 'SECURITY_OPERATION_PLAN_EXPIRED');
    }
    const signature = this.verifySignature(plan);
    if (!signature.ok) throw new SecurityStudioOperationError('Security operation plan signature is invalid.', 'SECURITY_OPERATION_PLAN_SIGNATURE');
    if (plan.baseFingerprint !== this.fingerprint()) {
      throw new SecurityStudioOperationError('Security state changed after the operation was planned.', 'SECURITY_OPERATION_BASE_DRIFT', {
        planned: plan.baseFingerprint,
        current: this.fingerprint(),
      });
    }
    if (this.requireMfa && options.mfa !== true) {
      throw new SecurityStudioOperationError(`Security operation [${operation.id}] requires MFA.`, 'SECURITY_OPERATION_MFA_REQUIRED');
    }
    if (this.requireRecentAuthentication && options.recentAuthentication !== true) {
      throw new SecurityStudioOperationError(`Security operation [${operation.id}] requires recent authentication.`, 'SECURITY_OPERATION_RECENT_AUTH_REQUIRED');
    }
    const approvers = new Set((options.approvals || []).map(actorId).filter(Boolean));
    approvers.delete(actor);
    const requiredApproval = operation.approval === 'two-person' || (operation.destructive && this.requireTwoPerson);
    if (requiredApproval && approvers.size < 1) {
      throw new SecurityStudioOperationError(`Security operation [${operation.id}] requires an independent approver.`, 'SECURITY_OPERATION_APPROVAL_REQUIRED');
    }

    const security = this.security();
    let context = {
      operation: operation.authorization,
      actor: { id: actor, type: options.actor?.type || plan.actor?.type || 'console' },
      assurance: {
        authenticated: true,
        mfa: options.mfa === true,
        recentAuthentication: options.recentAuthentication === true,
        secureTransport: true,
      },
    };
    if (typeof security?.context === 'function') context = await security.context(context);
    if (this.enforceAuthorization && typeof security?.authorize === 'function') {
      await security.authorize(operation.authorization, context, {
        policies: options.policies || [],
        global: true,
      });
    }
    return context;
  }
}

export class SecurityApprovalManager {
  constructor(options = {}) {
    this.root = path.resolve(options.root || rootOf(options.app));
    this.path = resolveInside(this.root, options.path || 'storage/framework/security-studio/approvals/approvals.json');
    this.maxApprovals = Math.max(1, Number(options.maxApprovals) || 10_000);
  }

  async list() {
    const data = await readJson(this.path, { approvals: [] });
    return Array.isArray(data?.approvals) ? data.approvals : [];
  }

  async approve(planId, actor, options = {}) {
    const id = actorId(actor);
    if (!id) throw new Error('Security approval requires an actor.');
    const entry = {
      id: `${planId}:${id}`,
      planId: String(planId),
      actor: { id, type: String(actor?.type || 'console') },
      reason: options.reason == null ? null : String(options.reason),
      approvedAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + Math.max(1_000, Number(options.ttlMs) || 15 * 60_000)).toISOString(),
    };
    const approvals = (await this.list()).filter((value) => value.id !== entry.id);
    approvals.push(entry);
    if (approvals.length > this.maxApprovals) approvals.splice(0, approvals.length - this.maxApprovals);
    await writeAtomic(this.path, `${JSON.stringify({ schemaVersion: 1, approvals }, null, 2)}\n`, { mode: 0o600 });
    return entry;
  }

  async validFor(planId) {
    const now = Date.now();
    return (await this.list()).filter((entry) => entry.planId === String(planId) && Date.parse(entry.expiresAt) > now);
  }
}

export class SecurityOperationJournal {
  constructor(options = {}) {
    this.root = path.resolve(options.root || rootOf(options.app));
    this.path = resolveInside(this.root, options.path || 'storage/framework/security-studio/operations/journal.jsonl');
    this.key = options.key || process.env.SECURITY_STUDIO_JOURNAL_HMAC_KEY || null;
    this.maxBytes = Math.max(1, Number(options.maxBytes) || 64 * 1024 * 1024);
    this.lastHash = null;
  }

  digest(record) {
    return this.key
      ? hmacSha256(this.key, stableStringify(record))
      : sha256(stableStringify(record));
  }

  async loadLastHash() {
    if (this.lastHash) return this.lastHash;
    try {
      const line = (await fs.readFile(this.path, 'utf8')).trim().split('\n').filter(Boolean).at(-1);
      this.lastHash = line ? JSON.parse(line).hash || null : null;
    } catch (error) { if (error?.code !== 'ENOENT') throw error; }
    return this.lastHash;
  }

  async append(input) {
    await fs.mkdir(path.dirname(this.path), { recursive: true, mode: 0o700 });
    const record = {
      schemaVersion: 1,
      id: String(input.id || input.planId || ''),
      operation: String(input.operation || ''),
      status: String(input.status || 'recorded'),
      actor: redact(input.actor || {}),
      reason: input.reason == null ? null : String(input.reason),
      planId: input.planId == null ? null : String(input.planId),
      timestamp: new Date().toISOString(),
      previousHash: await this.loadLastHash(),
      metadata: redact(input.metadata || {}),
      signed: Boolean(this.key),
    };
    const hash = this.digest(record);
    const line = `${JSON.stringify({ ...record, hash })}\n`;
    let size = 0;
    try { size = (await fs.stat(this.path)).size; } catch (error) { if (error?.code !== 'ENOENT') throw error; }
    if (size + Buffer.byteLength(line) > this.maxBytes) throw new RangeError(`Security operation journal exceeds ${this.maxBytes} bytes.`);
    await fs.appendFile(this.path, line, { mode: 0o600 });
    this.lastHash = hash;
    return { ...record, hash };
  }

  async verify() {
    let lines = [];
    try { lines = (await fs.readFile(this.path, 'utf8')).split('\n').filter(Boolean); }
    catch (error) { if (error?.code === 'ENOENT') return { ok: true, records: 0, signed: Boolean(this.key) }; throw error; }
    let previousHash = null;
    for (let index = 0; index < lines.length; index += 1) {
      const entry = JSON.parse(lines[index]);
      const hash = entry.hash;
      const record = { ...entry };
      delete record.hash;
      if (record.previousHash !== previousHash) return { ok: false, records: index, error: 'previous-hash-mismatch', index };
      if (this.digest(record) !== hash) return { ok: false, records: index, error: 'hash-mismatch', index };
      previousHash = hash;
    }
    return { ok: true, records: lines.length, lastHash: previousHash, signed: Boolean(this.key) };
  }
}

export class SecurityOperationRunner {
  constructor(options = {}) {
    this.guard = options.guard;
    this.journal = options.journal;
    this.approvals = options.approvals;
    this.resolveSecurity = options.security;
    this.locks = new Map();
  }

  async run(definition, plan, options = {}) {
    const operation = typeof definition?.describe === 'function' ? definition.describe() : definition;
    const lockKey = operation.lock || operation.id;
    if (this.locks.has(lockKey)) throw new SecurityStudioOperationError(`Security operation lock [${lockKey}] is held.`, 'SECURITY_OPERATION_LOCKED');
    const approvals = options.approvals || await this.approvals?.validFor?.(plan.id) || [];
    const context = await this.guard.authorize(operation, plan, { ...options, approvals });
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(new Error(`Security operation [${operation.id}] timed out.`)), operation.timeoutMs);
    timeout.unref?.();
    this.locks.set(lockKey, { planId: plan.id, acquiredAt: Date.now() });
    await this.journal?.append?.({
      planId: plan.id,
      operation: operation.id,
      status: 'started',
      actor: context.actor || plan.actor,
      reason: plan.reason,
      metadata: { baseFingerprint: plan.baseFingerprint },
    });
    try {
      const executor = options.executor || operation.class?.apply;
      if (typeof executor !== 'function') throw new Error(`Security operation [${operation.id}] has no executor.`);
      const result = await executor.call(operation.class, cloneSafe(plan.input), {
        ...options,
        plan,
        context,
        security: typeof this.resolveSecurity === 'function' ? this.resolveSecurity() : this.resolveSecurity,
        signal: controller.signal,
      });
      await this.journal?.append?.({
        planId: plan.id,
        operation: operation.id,
        status: 'completed',
        actor: context.actor || plan.actor,
        reason: plan.reason,
        metadata: { result: redact(result) },
      });
      return { ok: true, planId: plan.id, operation: operation.id, result: redact(result) };
    } catch (error) {
      await this.journal?.append?.({
        planId: plan.id,
        operation: operation.id,
        status: 'failed',
        actor: context.actor || plan.actor,
        reason: plan.reason,
        metadata: { error: { name: error?.name || 'Error', code: error?.code || null, message: error?.message || String(error) } },
      });
      throw error;
    } finally {
      clearTimeout(timeout);
      this.locks.delete(lockKey);
    }
  }

  status() { return [...this.locks].map(([key, value]) => ({ key, ...value })); }
}

function methodOperation(id, authorization, methods, options = {}) {
  return class extends SecurityOperationDefinition {
    static id = id;
    static description = options.description || id;
    static mode = options.destructive === false ? 'plan' : 'apply';
    static authorization = authorization;
    static destructive = options.destructive !== false;
    static approval = options.approval || (this.destructive ? 'two-person' : 'none');
    static timeoutMs = options.timeoutMs || 60_000;
    static lock = id;
    static async apply(input, context = {}) {
      const security = context.security;
      const targets = [
        security?.studio,
        security?.incidents,
        security?.incidentCoordinator,
        security?.quarantine,
        security?.quarantineRegistry,
        security?.keys,
        security?.keyCoordinator,
        security?.recorder,
        security,
      ];
      for (const target of targets.filter(Boolean)) {
        for (const method of methods) {
          if (typeof target?.[method] === 'function') return redact(await target[method](input, context));
        }
      }
      throw new Error(`Security operation [${id}] is unsupported by the active runtime.`);
    }
  };
}

export const BUILT_IN_OPERATIONS = Object.freeze([
  methodOperation('security.posture.inspect', 'security.posture.read', ['posture', 'evaluatePosture', 'snapshot'], { destructive: false, approval: 'none' }),
  methodOperation('security.incident.create', 'security.incidents.create', ['createIncident', 'create', 'open'], { approval: 'single' }),
  methodOperation('security.incident.acknowledge', 'security.incidents.acknowledge', ['acknowledgeIncident', 'acknowledge'], { approval: 'single' }),
  methodOperation('security.incident.contain', 'security.incidents.contain', ['containIncident', 'contain'], { approval: 'two-person' }),
  methodOperation('security.incident.resolve', 'security.incidents.resolve', ['resolveIncident', 'resolve'], { approval: 'single' }),
  methodOperation('security.quarantine.add', 'security.quarantine.add', ['quarantine', 'add', 'put'], { approval: 'single' }),
  methodOperation('security.quarantine.release', 'security.quarantine.release', ['releaseQuarantine', 'release', 'remove'], { approval: 'two-person' }),
  methodOperation('security.key.rotate', 'security.keys.rotate', ['rotateKey', 'rotate'], { approval: 'two-person' }),
  methodOperation('security.flight.clear', 'security.flight.clear', ['clearFlightRecorder', 'clear'], { approval: 'single' }),
]);

export function registerBuiltInOperations(registry) {
  for (const Operation of BUILT_IN_OPERATIONS) {
    try { registry.register(Operation); }
    catch (error) { if (!/already registered/.test(error.message)) throw error; }
  }
}

export const LEGACY_MUTATIONS = Object.freeze({
  'security:key:rotate': { id: 'security.key.rotate', approval: 'two-person' },
  'security:incident:create': { id: 'security.incident.create', approval: 'single' },
  'security:incident:acknowledge': { id: 'security.incident.acknowledge', approval: 'single' },
  'security:incident:contain': { id: 'security.incident.contain', approval: 'two-person' },
  'security:incident:resolve': { id: 'security.incident.resolve', approval: 'single' },
  'security:quarantine:add': { id: 'security.quarantine.add', approval: 'single' },
  'security:quarantine:release': { id: 'security.quarantine.release', approval: 'two-person' },
  'security:flight:clear': { id: 'security.flight.clear', approval: 'single' },
});

function appendGuardOptions(signature) {
  let output = String(signature || '');
  for (const fragment of [
    '{--plan=}', '{--apply}', '{--reason=}', '{--actor=}',
    '{--approval=*}', '{--base-fingerprint=}', '{--mfa}', '{--recent-auth}',
  ]) {
    const key = fragment.replace(/[{}]/g, '').split('=')[0];
    if (!output.includes(key)) output += ` ${fragment}`;
  }
  return output.trim();
}

function optionsObject(args) {
  const last = args.at(-1);
  if (isPlainObject(last)) return last;
  const options = Object.create(null);
  args.push(options);
  return options;
}

export class SecurityLegacyCommandGuard {
  constructor(options = {}) {
    this.guard = options.guard;
    this.runner = options.runner;
    this.enabled = options.enabled !== false;
  }

  wrap(command) {
    if (!this.enabled || !command || command.__securityOperationsGuarded) return command;
    const name = String(command.name || command.signature || '').trim().split(/\s+/)[0];
    const metadata = LEGACY_MUTATIONS[name];
    const method = ['handle', 'run', 'execute'].find((value) => typeof command[value] === 'function');
    if (!metadata || !method) return command;
    const original = command[method].bind(command);
    const Operation = class extends SecurityOperationDefinition {
      static id = metadata.id;
      static mode = 'apply';
      static authorization = metadata.id;
      static destructive = true;
      static approval = metadata.approval;
      static timeoutMs = 60_000;
      static lock = metadata.id;
    };
    command.signature = appendGuardOptions(command.signature || name);
    command.destructive = true;
    command.remoteAllowed = false;
    command.__securityOperationsGuarded = true;
    command[method] = async (...args) => {
      const options = optionsObject(args);
      const actor = {
        id: options.actor || process.env.USER || 'local-console',
        type: 'console',
      };
      const suppliedPlan = parseJson(options.plan, null);
      const plan = suppliedPlan || this.guard.createPlan(Operation, {
        command: name,
        arguments: redact(args.slice(0, -1)),
        options: redact(options),
      }, {
        actor,
        reason: options.reason,
        baseFingerprint: options.baseFingerprint || options['base-fingerprint'],
        metadata: { legacyCommand: name },
      });
      if (!parseBoolean(options.apply, false)) {
        return {
          ok: true,
          planOnly: true,
          plan,
          applyHint: `${name} --plan='<json>' --apply --reason=<reason> --actor=<actor>`,
        };
      }
      if (this.guard.requirePlanInput && !suppliedPlan) {
        throw new SecurityStudioOperationError('Production Security mutation requires --plan=<json>.', 'SECURITY_OPERATION_PLAN_REQUIRED');
      }
      const rawApprovals = options.approval || options.approvals || [];
      const approvals = (Array.isArray(rawApprovals) ? rawApprovals : String(rawApprovals).split(','))
        .map((id) => ({ id: String(id).trim(), type: 'console' }))
        .filter((entry) => entry.id);
      return this.runner.run(Operation, plan, {
        apply: true,
        actor,
        reason: options.reason,
        approvals,
        mfa: parseBoolean(options.mfa, false),
        recentAuthentication: parseBoolean(options.recentAuth ?? options['recent-auth'], false),
        remote: options.remote === true,
        executor: async () => original(...args),
      });
    };
    return command;
  }
}
