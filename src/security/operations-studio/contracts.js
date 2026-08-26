'use strict';

import {
  cloneSafe,
  deepFreeze,
  isPlainObject,
  normalizeIdentifier,
  stableStringify,
} from './support.js';

const VARIABLE_TYPES = new Set([
  'any', 'string', 'boolean', 'integer', 'number',
  'array', 'object', 'enum', 'identifier', 'duration',
]);

export class SecurityVariableContract {
  constructor(name, input = {}) {
    const rule = typeof input === 'string' ? { type: input } : input;
    if (!isPlainObject(rule)) throw new TypeError(`Security variable [${name}] must be a plain object.`);
    this.name = String(name);
    this.type = String(rule.type || 'any');
    if (!VARIABLE_TYPES.has(this.type)) throw new TypeError(`Unsupported Security variable type [${this.type}].`);
    this.required = rule.required === true;
    this.nullable = rule.nullable === true;
    this.sensitive = rule.sensitive === true;
    this.enum = Object.freeze([...(rule.enum || [])].map(String));
    this.maxBytes = Math.max(1, Number(rule.maxBytes) || 65_536);
    this.description = String(rule.description || '');
    deepFreeze(this);
  }

  validate(value) {
    const issues = [];
    if (value === undefined) {
      if (this.required) issues.push({ code: 'SECURITY_VARIABLE_REQUIRED', severity: 'error', variable: this.name });
      return issues;
    }
    if (value === null) {
      if (!this.nullable) issues.push({ code: 'SECURITY_VARIABLE_NULL', severity: 'error', variable: this.name });
      return issues;
    }
    let valid = true;
    if (['string', 'identifier', 'duration'].includes(this.type)) valid = typeof value === 'string';
    else if (this.type === 'boolean') valid = typeof value === 'boolean';
    else if (this.type === 'integer') valid = Number.isSafeInteger(value);
    else if (this.type === 'number') valid = typeof value === 'number' && Number.isFinite(value);
    else if (this.type === 'array') valid = Array.isArray(value);
    else if (this.type === 'object') valid = isPlainObject(value);
    else if (this.type === 'enum') valid = this.enum.includes(String(value));
    if (!valid) issues.push({ code: 'SECURITY_VARIABLE_TYPE', severity: 'error', variable: this.name, expected: this.type });
    if (Buffer.byteLength(stableStringify(value)) > this.maxBytes) {
      issues.push({ code: 'SECURITY_VARIABLE_BYTES', severity: 'error', variable: this.name, maxBytes: this.maxBytes });
    }
    return issues;
  }

  toJSON() {
    return {
      name: this.name,
      type: this.type,
      required: this.required,
      nullable: this.nullable,
      sensitive: this.sensitive,
      enum: [...this.enum],
      maxBytes: this.maxBytes,
      description: this.description,
    };
  }
}

export class SecurityOperationDefinition {
  static id = null;
  static description = '';
  static mode = 'read';
  static capability = 'security';
  static authorization = 'security.operations.read';
  static destructive = false;
  static remoteAllowed = false;
  static requiresApply = false;
  static requiresReason = false;
  static approval = 'none';
  static timeoutMs = 30_000;
  static lock = null;
  static input = Object.freeze({});
  static output = Object.freeze({});
  static async apply() { throw new Error(`${this.name}.apply() is not implemented.`); }

  static describe() {
    const id = normalizeIdentifier(this.id || this.name, 'Security operation id');
    const mode = String(this.mode || 'read');
    const approval = String(this.approval || 'none');
    if (!['read', 'plan', 'apply'].includes(mode)) throw new TypeError(`Unsupported Security operation mode [${mode}].`);
    if (!['none', 'single', 'two-person'].includes(approval)) throw new TypeError(`Unsupported Security approval mode [${approval}].`);
    if (this.destructive && mode === 'read') throw new TypeError(`Destructive Security operation [${id}] cannot use read mode.`);
    const input = Object.fromEntries(Object.entries(this.input || {}).map(([name, rule]) => [
      name,
      rule instanceof SecurityVariableContract ? rule : new SecurityVariableContract(name, rule),
    ]));
    return deepFreeze({
      kind: 'operation',
      id,
      description: String(this.description || ''),
      mode,
      capability: normalizeIdentifier(this.capability || 'security', 'Security capability'),
      authorization: normalizeIdentifier(this.authorization || 'security.operations.read', 'Security authorization'),
      destructive: this.destructive === true,
      remoteAllowed: this.remoteAllowed === true,
      requiresApply: this.requiresApply === true || this.destructive === true,
      requiresReason: this.requiresReason === true || this.destructive === true,
      approval,
      timeoutMs: Math.max(1, Number(this.timeoutMs) || 30_000),
      lock: this.lock == null ? null : String(this.lock),
      input,
      output: cloneSafe(this.output || {}),
      class: this,
    });
  }
}

export class SecurityBaselineDefinition {
  static id = null;
  static version = '1.0.0';
  static environment = null;
  static profile = null;
  static rules = Object.freeze([]);
  static metadata = Object.freeze({});
  static describe() {
    const id = normalizeIdentifier(this.id || this.name, 'Security baseline id');
    if (!Array.isArray(this.rules)) throw new TypeError('Security baseline rules must be an array.');
    return deepFreeze({
      kind: 'baseline',
      id,
      version: String(this.version || '1.0.0'),
      environment: this.environment == null ? null : String(this.environment),
      profile: this.profile == null ? null : String(this.profile),
      rules: this.rules.map((rule, index) => ({
        id: normalizeIdentifier(rule.id || `${id}.rule-${index + 1}`, 'Security baseline rule id'),
        path: String(rule.path || ''),
        operator: String(rule.operator || 'equals'),
        expected: cloneSafe(rule.expected),
        severity: String(rule.severity || 'high'),
        remediation: String(rule.remediation || ''),
        control: rule.control == null ? null : String(rule.control),
      })),
      metadata: cloneSafe(this.metadata || {}),
      class: this,
    });
  }
}

export class SecurityControlDefinition {
  static id = null;
  static title = '';
  static family = 'application';
  static severity = 'high';
  static capabilities = Object.freeze([]);
  static evidence = Object.freeze([]);
  static implementation = Object.freeze([]);
  static describe() {
    return deepFreeze({
      kind: 'control',
      id: normalizeIdentifier(this.id || this.name, 'Security control id'),
      title: String(this.title || ''),
      family: normalizeIdentifier(this.family || 'application', 'Security control family'),
      severity: String(this.severity || 'high'),
      capabilities: [...new Set((this.capabilities || []).map(String))],
      evidence: [...new Set((this.evidence || []).map(String))],
      implementation: [...new Set((this.implementation || []).map(String))],
      class: this,
    });
  }
}

export class SecurityPlaybookDefinition {
  static id = null;
  static title = '';
  static severity = 'high';
  static triggers = Object.freeze([]);
  static steps = Object.freeze([]);
  static verification = Object.freeze([]);
  static describe() {
    if (!Array.isArray(this.steps)) throw new TypeError('Security playbook steps must be an array.');
    return deepFreeze({
      kind: 'playbook',
      id: normalizeIdentifier(this.id || this.name, 'Security playbook id'),
      title: String(this.title || ''),
      severity: String(this.severity || 'high'),
      triggers: [...new Set((this.triggers || []).map(String))],
      steps: this.steps.map((step, index) => ({
        id: normalizeIdentifier(step.id || `step-${index + 1}`, 'Security playbook step id'),
        operation: normalizeIdentifier(step.operation, 'Security playbook operation'),
        parallel: step.parallel === true,
        continueOnError: step.continueOnError === true,
        timeoutMs: Math.max(1, Number(step.timeoutMs) || 30_000),
        input: cloneSafe(step.input || {}),
      })),
      verification: cloneSafe(this.verification || []),
      class: this,
    });
  }
}

export class SecurityExceptionDefinition {
  static id = null;
  static owner = null;
  static reason = '';
  static scope = Object.freeze([]);
  static compensatingControls = Object.freeze([]);
  static createdAt = null;
  static expiresAt = null;
  static reviewAt = null;
  static reference = null;
  static describe() {
    const expiresAt = this.expiresAt == null ? null : new Date(this.expiresAt).toISOString();
    return deepFreeze({
      kind: 'exception',
      id: normalizeIdentifier(this.id || this.name, 'Security exception id'),
      owner: String(this.owner || ''),
      reason: String(this.reason || ''),
      scope: [...new Set((this.scope || []).map(String))],
      compensatingControls: [...new Set((this.compensatingControls || []).map(String))],
      createdAt: this.createdAt == null ? null : new Date(this.createdAt).toISOString(),
      expiresAt,
      reviewAt: this.reviewAt == null ? null : new Date(this.reviewAt).toISOString(),
      reference: this.reference == null ? null : String(this.reference),
      expired: expiresAt ? Date.now() > Date.parse(expiresAt) : false,
      class: this,
    });
  }
}

export class SecurityIntegrationDefinition {
  static id = null;
  static module = null;
  static bindings = Object.freeze([]);
  static controls = Object.freeze([]);
  static async probe() { return { ok: false, available: false }; }
  static describe() {
    return deepFreeze({
      kind: 'integration',
      id: normalizeIdentifier(this.id || this.name, 'Security integration id'),
      module: normalizeIdentifier(this.module || this.id || this.name, 'Security integration module'),
      bindings: [...new Set((this.bindings || []).map(String))],
      controls: [...new Set((this.controls || []).map(String))],
      class: this,
    });
  }
}

export class SecurityStoryDefinition {
  static id = null;
  static target = null;
  static state = Object.freeze({});
  static expected = Object.freeze({});
  static describe() {
    return deepFreeze({
      kind: 'story',
      id: normalizeIdentifier(this.id || this.name, 'Security story id'),
      target: this.target == null ? null : String(this.target),
      state: cloneSafe(this.state || {}),
      expected: cloneSafe(this.expected || {}),
      class: this,
    });
  }
}
