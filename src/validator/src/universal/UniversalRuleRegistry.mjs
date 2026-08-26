'use strict';

import { deepFreeze } from './support.mjs';
import { capabilitySet, RULE_CAPABILITY, RULE_PHASE, VALIDATION_TARGET } from './contracts.mjs';
import { UniversalValidationConfigurationError } from './errors.mjs';

function normalizeDefinition(name, input = {}) {
  const canonical = String(input.name || name || '').trim();
  if (!canonical) throw new UniversalValidationConfigurationError('Validation rule name is required.');
  if (typeof input.validate !== 'function' && typeof input.transform !== 'function') throw new UniversalValidationConfigurationError(`Validation rule [${canonical}] requires validate() or transform().`);
  const aliases = [...new Set((input.aliases || []).map(String).filter(Boolean))];
  const capabilities = capabilitySet(input.capabilities?.length ? input.capabilities : [RULE_CAPABILITY.PORTABLE]);
  const targets = capabilitySet(input.targets?.length ? input.targets : [VALIDATION_TARGET.UNIVERSAL, VALIDATION_TARGET.NODE, VALIDATION_TARGET.BROWSER, VALIDATION_TARGET.WORKER]);
  return deepFreeze({
    name: canonical,
    aliases,
    phase: Number(input.phase || RULE_PHASE.CONSTRAINT),
    kind: input.kind || (typeof input.transform === 'function' ? 'normalizer' : 'validator'),
    async: input.async === true,
    workerSafe: input.workerSafe !== false,
    deterministic: input.deterministic !== false,
    sideEffect: input.sideEffect === true,
    batchable: input.batchable === true,
    cacheable: input.cacheable === true,
    cost: input.cost || 'low',
    privacy: input.privacy || 'public',
    code: input.code || canonical.replace(/([a-z])([A-Z])/g, '$1_$2').toUpperCase(),
    severity: input.severity || 'error',
    status: Number.isInteger(input.status) ? input.status : 422,
    version: String(input.version || '1.0.0'),
    owner: input.owner || 'rawnode',
    message: input.message || `The {attribute} field failed ${canonical} validation.`,
    capabilities,
    targets,
    dependencies: Object.freeze([...(input.dependencies || [])]),
    argumentContract: input.argumentContract || null,
    native: input.native || null,
    jsonSchema: input.jsonSchema || null,
    openApi: input.openApi || input.jsonSchema || null,
    validate: input.validate,
    transform: input.transform,
  });
}

export class UniversalRuleRegistry {
  constructor(options = {}) {
    this.rules = new Map();
    this.aliases = new Map();
    this.generation = 0;
    this.frozen = false;
    this.maxRules = Math.max(1, Number(options.maxRules || 10_000));
    this.duplicate = options.duplicate || 'reject';
  }

  register(name, definition = {}, options = {}) {
    if (this.frozen) throw new UniversalValidationConfigurationError('Universal rule registry is frozen.');
    const normalized = normalizeDefinition(name, definition);
    const policy = options.duplicate || this.duplicate;
    if (this.rules.has(normalized.name) && policy !== 'replace') {
      if (policy === 'ignore') return this.rules.get(normalized.name);
      throw new UniversalValidationConfigurationError(`Validation rule [${normalized.name}] is already registered.`);
    }
    if (!this.rules.has(normalized.name) && this.rules.size >= this.maxRules) throw new UniversalValidationConfigurationError(`Validation rule registry exceeds ${this.maxRules} entries.`);
    this.rules.set(normalized.name, normalized);
    for (const alias of normalized.aliases) {
      if (this.aliases.has(alias) && this.aliases.get(alias) !== normalized.name && policy !== 'replace') throw new UniversalValidationConfigurationError(`Validation rule alias [${alias}] is already registered.`);
      this.aliases.set(alias, normalized.name);
    }
    this.generation++;
    return normalized;
  }

  get(name) {
    const key = String(name || '');
    return this.rules.get(key) || this.rules.get(this.aliases.get(key)) || null;
  }
  has(name) { return Boolean(this.get(name)); }
  unregister(name) {
    if (this.frozen) throw new UniversalValidationConfigurationError('Universal rule registry is frozen.');
    const definition = this.get(name); if (!definition) return false;
    this.rules.delete(definition.name);
    for (const [alias, canonical] of this.aliases) if (canonical === definition.name) this.aliases.delete(alias);
    this.generation++;
    return true;
  }
  list() { return [...this.rules.values()].sort((a, b) => a.phase - b.phase || a.name.localeCompare(b.name)); }
  snapshot() { return deepFreeze({ generation: this.generation, frozen: this.frozen, rules: this.list().map((rule) => ({ name: rule.name, aliases: rule.aliases, phase: rule.phase, kind: rule.kind, async: rule.async, workerSafe: rule.workerSafe, targets: rule.targets, capabilities: rule.capabilities, code: rule.code, version: rule.version })) }); }
  freeze() { this.frozen = true; return this; }
  clone(options = {}) { const registry = new UniversalRuleRegistry({ maxRules: this.maxRules, duplicate: options.duplicate || 'replace' }); for (const rule of this.rules.values()) registry.register(rule.name, rule, { duplicate: 'replace' }); return registry; }
}

export default UniversalRuleRegistry;
