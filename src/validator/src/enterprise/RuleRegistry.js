'use strict';

const { EventEmitter } = require('node:events');
const { PHASES } = require('./constants');
const { ValidationConfigurationError } = require('./errors');
const { cloneSafe, deepFreeze } = require('./support');

function normalizeName(name) {
  const value = String(name || '').trim();
  if (!value) throw new ValidationConfigurationError('Rule name cannot be empty.');
  if (!/^[A-Za-z_$][A-Za-z0-9_$.-]*$/.test(value)) {
    throw new ValidationConfigurationError(`Invalid rule name [${value}].`);
  }
  return value;
}

function normalizeAliases(aliases = []) {
  return Array.from(new Set((Array.isArray(aliases) ? aliases : [aliases]).filter(Boolean).map(normalizeName)));
}

function normalizeStrings(value = []) {
  const list = Array.isArray(value) ? value : value == null ? [] : [value];
  return Object.freeze([...new Set(list.map(String).map((item) => item.trim()).filter(Boolean))]);
}

function ruleContract(name, definition = {}) {
  const database = name === 'unique' || name === 'exists';
  const network = ['emailDomain', 'dns', 'mx', 'smtp', 'reachable', 'urlReachable'].includes(name);
  const portable = definition.workerSafe === true && !database && !network && definition.sensitive !== true;
  const capabilities = normalizeStrings(definition.capabilities?.length
    ? definition.capabilities
    : database
      ? ['database', 'server-authoritative']
      : network
        ? ['network', 'server-authoritative']
        : portable
          ? ['portable']
          : ['server-authoritative']);
  const targets = normalizeStrings(definition.targets?.length
    ? definition.targets
    : capabilities.includes('portable')
      ? ['universal', 'node', 'browser', 'worker']
      : ['node', 'server']);
  return {
    capabilities,
    targets,
    deterministic: definition.deterministic !== false,
    sideEffect: definition.sideEffect || (database || network ? 'read' : 'none'),
    batchable: definition.batchable === true || database,
    cacheable: definition.cacheable === true,
    cancellation: definition.cancellation !== false && (definition.async === true || database || network),
    privacy: definition.privacy || (definition.sensitive ? 'sensitive' : database || network ? 'private' : 'public'),
    argumentContract: cloneSafe(definition.argumentContract || null),
    nativeConstraint: cloneSafe(definition.nativeConstraint || null),
    jsonSchema: cloneSafe(definition.jsonSchema || null),
    openApi: cloneSafe(definition.openApi || null),
    deprecated: definition.deprecated === true,
    replacement: definition.replacement || null,
  };
}

class RuleRegistry extends EventEmitter {
  constructor(options = {}) {
    super();
    this.duplicate = options.duplicate || 'reject';
    this._rules = new Map();
    this._aliases = new Map();
    this._generation = 0;
    this._frozen = false;
  }

  get generation() { return this._generation; }
  get size() { return this._rules.size; }
  get frozen() { return this._frozen; }

  register(name, definition = {}, options = {}) {
    if (this._frozen) throw new ValidationConfigurationError('Rule registry is frozen.');
    const canonical = normalizeName(name);
    const duplicate = options.duplicate || definition.duplicate || this.duplicate;
    const existing = this._rules.get(canonical) || null;

    if (existing) {
      if (duplicate === 'ignore') return existing;
      if (duplicate !== 'replace') throw new ValidationConfigurationError(`Rule [${canonical}] is already registered.`);
    } else if (this._aliases.has(canonical)) {
      throw new ValidationConfigurationError(`Rule [${canonical}] conflicts with an existing alias.`);
    }

    const validate = typeof definition === 'function' ? definition : definition.validate;
    if (typeof validate !== 'function') {
      throw new ValidationConfigurationError(`Rule [${canonical}] must define validate().`);
    }

    const contract = ruleContract(canonical, definition);
    const entry = deepFreeze({
      name: canonical,
      aliases: normalizeAliases(definition.aliases),
      phase: Number.isFinite(definition.phase) ? definition.phase : PHASES.CONSTRAINT,
      kind: definition.kind || 'validator',
      async: definition.async === true,
      workerSafe: definition.workerSafe === true,
      sensitive: definition.sensitive === true,
      cost: Number.isFinite(definition.cost) ? definition.cost : 1,
      bail: definition.bail === true,
      code: definition.code || `INVALID_${canonical.replace(/[^A-Za-z0-9]/g, '_').toUpperCase()}`,
      status: Number.isInteger(definition.status) ? definition.status : 422,
      severity: definition.severity || 'error',
      message: definition.message || `The field {field} failed the ${canonical} rule.`,
      validate,
      transform: typeof definition.transform === 'function' ? definition.transform : null,
      compile: typeof definition.compile === 'function' ? definition.compile : null,
      describe: typeof definition.describe === 'function' ? definition.describe : null,
      owner: definition.owner || options.owner || 'application',
      version: definition.version || '1',
      capabilities: contract.capabilities,
      targets: contract.targets,
      deterministic: contract.deterministic,
      sideEffect: contract.sideEffect,
      batchable: contract.batchable,
      cacheable: contract.cacheable,
      cancellation: contract.cancellation,
      privacy: contract.privacy,
      argumentContract: contract.argumentContract,
      nativeConstraint: contract.nativeConstraint,
      jsonSchema: contract.jsonSchema,
      openApi: contract.openApi,
      deprecated: contract.deprecated,
      replacement: contract.replacement,
      meta: cloneSafe(definition.meta || null),
    });

    // Validate the complete replacement before mutating registry state. Existing
    // aliases owned by the same canonical rule are allowed during replacement;
    // every other collision aborts without losing the old registration.
    for (const alias of entry.aliases) {
      const aliasOwner = this._aliases.get(alias);
      if (
        alias === canonical
        || (this._rules.has(alias) && alias !== canonical)
        || (aliasOwner && aliasOwner !== canonical)
      ) {
        throw new ValidationConfigurationError(`Rule alias [${alias}] conflicts with an existing rule or alias.`);
      }
    }

    if (existing) {
      for (const alias of existing.aliases) this._aliases.delete(alias);
      this._rules.delete(canonical);
      this.emit('unregistered', existing);
    }

    this._rules.set(canonical, entry);
    for (const alias of entry.aliases) this._aliases.set(alias, canonical);
    this._generation++;
    this.emit('registered', entry);
    return entry;
  }

  unregister(name) {
    if (this._frozen) throw new ValidationConfigurationError('Rule registry is frozen.');
    const canonical = this.resolveName(name);
    if (!canonical) return false;
    const entry = this._rules.get(canonical);
    if (!entry) return false;
    for (const alias of entry.aliases) this._aliases.delete(alias);
    this._rules.delete(canonical);
    this._generation++;
    this.emit('unregistered', entry);
    return true;
  }

  resolveName(name) {
    const normalized = String(name || '').trim();
    if (this._rules.has(normalized)) return normalized;
    return this._aliases.get(normalized) || null;
  }

  get(name) {
    const canonical = this.resolveName(name);
    return canonical ? this._rules.get(canonical) || null : null;
  }

  has(name) { return this.get(name) !== null; }
  list() { return Array.from(this._rules.values()).sort((a, b) => a.phase - b.phase || a.name.localeCompare(b.name)); }
  aliases() { return Object.fromEntries(this._aliases); }

  snapshot() {
    return {
      generation: this._generation,
      frozen: this._frozen,
      rules: this.list().map((entry) => ({
        name: entry.name,
        aliases: entry.aliases.slice(),
        phase: entry.phase,
        kind: entry.kind,
        async: entry.async,
        workerSafe: entry.workerSafe,
        code: entry.code,
        owner: entry.owner,
        version: entry.version,
        capabilities: [...entry.capabilities],
        targets: [...entry.targets],
        deterministic: entry.deterministic,
        sideEffect: entry.sideEffect,
        batchable: entry.batchable,
        cacheable: entry.cacheable,
        cancellation: entry.cancellation,
        privacy: entry.privacy,
        deprecated: entry.deprecated,
        replacement: entry.replacement,
      })),
    };
  }

  freeze() { this._frozen = true; return this; }
  clone(options = {}) {
    const registry = new RuleRegistry({ duplicate: options.duplicate || this.duplicate });
    for (const entry of this._rules.values()) registry.register(entry.name, entry, { duplicate: 'replace' });
    return registry;
  }
}

module.exports = { RuleRegistry, ruleContract };


