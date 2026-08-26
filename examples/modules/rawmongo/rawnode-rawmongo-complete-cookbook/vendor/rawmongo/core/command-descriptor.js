'use strict';

import { RawMongoConfigurationError } from '../errors.js';

function bool(value, fallback = false) { return value === undefined ? fallback : value === true; }
function list(value) { return Object.freeze(Array.from(new Set((Array.isArray(value) ? value : value == null ? [] : [value]).map(String)))); }

export class CommandDescriptor {
  constructor(name, input = {}) {
    const normalized = String(name || '').trim();
    if (!normalized || normalized.startsWith('$')) {
      throw new RawMongoConfigurationError('RawMongo command descriptors require a canonical command name.', {
        code: 'RAWMONGO_COMMAND_DESCRIPTOR_INVALID',
        details: { name },
      });
    }
    this.name = normalized;
    this.aliases = list(input.aliases);
    this.category = String(input.category || (input.write ? 'write' : input.read ? 'read' : 'administrative'));
    this.read = bool(input.read, this.category === 'read');
    this.write = bool(input.write, ['write', 'ddl'].includes(this.category));
    this.ddl = bool(input.ddl, this.category === 'ddl');
    this.administrative = bool(input.administrative, this.category === 'administrative');
    this.cursor = bool(input.cursor);
    this.cursorContinuation = bool(input.cursorContinuation);
    this.transactionCommand = bool(input.transactionCommand);
    this.retryableRead = bool(input.retryableRead);
    this.retryableWrite = bool(input.retryableWrite);
    this.supportsSession = input.supportsSession !== false;
    this.requiresPrimary = bool(input.requiresPrimary, this.write || this.transactionCommand);
    this.idempotent = bool(input.idempotent, this.read);
    this.outcomeSensitive = bool(input.outcomeSensitive, this.write && !this.transactionCommand);
    this.unacknowledgedAllowed = input.unacknowledgedAllowed !== false;
    this.exhaust = bool(input.exhaust);
    this.minimumWireVersion = input.minimumWireVersion == null ? null : Number(input.minimumWireVersion);
    this.maximumWireVersion = input.maximumWireVersion == null ? null : Number(input.maximumWireVersion);
    this.cache = Object.freeze({
      readable: input.cache?.readable === true,
      invalidate: list(input.cache?.invalidate),
      tags: list(input.cache?.tags),
    });
    this.redaction = Object.freeze({ ...(input.redaction || {}) });
    this.metrics = Object.freeze({ name: input.metrics?.name || normalized, class: input.metrics?.class || this.category });
    this.queryBudget = Object.freeze({ ...(input.queryBudget || {}) });
    this.optionSchema = Object.freeze({ ...(input.optionSchema || {}) });
    this.responseCodec = input.responseCodec || null;
    this.statementIdSource = input.statementIdSource || null;
    this.metadata = Object.freeze({ ...(input.metadata || {}) });
    Object.freeze(this);
  }

  classify(command = {}, options = {}) {
    const concern = options.writeConcern ?? command.writeConcern;
    const unacknowledged = this.write && (concern?.w === 0 || concern === 0);
    let statementCount = 0;
    if (typeof this.statementIdSource === 'function') statementCount = Number(this.statementIdSource(command, options)) || 0;
    else if (this.name === 'insert') statementCount = command.documents?.length ?? options.documents?.length ?? 0;
    else if (this.name === 'update') statementCount = command.updates?.length ?? options.documents?.length ?? 0;
    else if (this.name === 'delete') statementCount = command.deletes?.length ?? options.documents?.length ?? 0;
    else if (this.name === 'findAndModify') statementCount = 1;
    return Object.freeze({
      descriptor: this,
      name: this.name,
      read: this.read,
      write: this.write,
      ddl: this.ddl,
      administrative: this.administrative,
      cursor: this.cursor,
      cursorContinuation: this.cursorContinuation,
      transactionCommand: this.transactionCommand,
      retryableRead: this.retryableRead,
      retryableWrite: this.retryableWrite && !unacknowledged,
      supportsSession: this.supportsSession && !unacknowledged,
      requiresPrimary: this.requiresPrimary,
      idempotent: this.idempotent,
      outcomeSensitive: this.outcomeSensitive,
      unacknowledged,
      statementIds: Object.freeze(Array.from({ length: Math.max(0, statementCount) }, (_value, index) => index)),
      registered: true,
    });
  }

  toJSON() {
    return {
      name: this.name,
      aliases: this.aliases,
      category: this.category,
      read: this.read,
      write: this.write,
      ddl: this.ddl,
      administrative: this.administrative,
      cursor: this.cursor,
      cursorContinuation: this.cursorContinuation,
      transactionCommand: this.transactionCommand,
      retryableRead: this.retryableRead,
      retryableWrite: this.retryableWrite,
      supportsSession: this.supportsSession,
      requiresPrimary: this.requiresPrimary,
      idempotent: this.idempotent,
      outcomeSensitive: this.outcomeSensitive,
      minimumWireVersion: this.minimumWireVersion,
      maximumWireVersion: this.maximumWireVersion,
      cache: this.cache,
      metrics: this.metrics,
      queryBudget: this.queryBudget,
      metadata: this.metadata,
    };
  }
}

export class CommandDescriptorRegistry {
  constructor(options = {}) {
    this.profile = String(options.profile || 'compat');
    this.unknownPolicy = options.unknownPolicy || (this.profile === 'strict' ? 'reject' : this.profile === 'production' ? 'conservative' : 'allow');
    this.maxDescriptors = Math.max(1, Number(options.maxDescriptors) || 512);
    this.descriptors = new Map();
    this.aliases = new Map();
    this.frozen = false;
    if (options.builtIn !== false) registerBuiltInCommandDescriptors(this);
    for (const [name, descriptor] of Object.entries(options.descriptors || {})) this.register(name, descriptor, { replace: true });
  }

  register(name, descriptor = {}, options = {}) {
    if (this.frozen) throw new RawMongoConfigurationError('RawMongo command descriptor registry is frozen.', { code: 'RAWMONGO_COMMAND_REGISTRY_FROZEN' });
    const value = descriptor instanceof CommandDescriptor ? descriptor : new CommandDescriptor(name, descriptor);
    if (this.descriptors.size >= this.maxDescriptors && !this.descriptors.has(value.name)) {
      throw new RawMongoConfigurationError(`RawMongo command descriptor limit ${this.maxDescriptors} exceeded.`, {
        code: 'RAWMONGO_COMMAND_REGISTRY_LIMIT',
        details: { maxDescriptors: this.maxDescriptors },
      });
    }
    if (this.descriptors.has(value.name) && options.replace !== true) {
      throw new RawMongoConfigurationError(`RawMongo command descriptor [${value.name}] is already registered.`, { code: 'RAWMONGO_COMMAND_DESCRIPTOR_DUPLICATE' });
    }
    this.descriptors.set(value.name, value);
    for (const alias of value.aliases) {
      if (this.aliases.has(alias) && options.replace !== true) {
        throw new RawMongoConfigurationError(`RawMongo command alias [${alias}] is already registered.`, { code: 'RAWMONGO_COMMAND_ALIAS_DUPLICATE' });
      }
      this.aliases.set(alias, value.name);
    }
    return value;
  }

  resolve(name) {
    const requested = String(name || 'unknown');
    return this.descriptors.get(requested) || this.descriptors.get(this.aliases.get(requested)) || null;
  }

  classify(name, command = {}, options = {}) {
    const descriptor = this.resolve(name);
    if (descriptor) return descriptor.classify(command, options);
    if (this.unknownPolicy === 'reject') {
      throw new RawMongoConfigurationError(`RawMongo command [${name}] has no registered descriptor in strict mode.`, {
        code: 'RAWMONGO_COMMAND_DESCRIPTOR_REQUIRED',
        details: { commandName: name, profile: this.profile },
      });
    }
    const concern = options.writeConcern ?? command.writeConcern;
    const explicitWrite = options.isWrite === true;
    const unacknowledged = explicitWrite && (concern?.w === 0 || concern === 0);
    return Object.freeze({
      descriptor: null,
      name: String(name || 'unknown'),
      read: !explicitWrite,
      write: explicitWrite,
      ddl: false,
      administrative: true,
      cursor: false,
      cursorContinuation: false,
      transactionCommand: false,
      retryableRead: false,
      retryableWrite: false,
      supportsSession: !unacknowledged,
      requiresPrimary: explicitWrite,
      idempotent: false,
      outcomeSensitive: explicitWrite,
      unacknowledged,
      statementIds: Object.freeze([]),
      registered: false,
    });
  }

  freeze() { this.frozen = true; return this; }
  snapshot() { return Object.freeze({ profile: this.profile, unknownPolicy: this.unknownPolicy, frozen: this.frozen, descriptors: Object.freeze(Array.from(this.descriptors.values(), (value) => Object.freeze(value.toJSON()))) }); }
}

function registerMany(registry, names, descriptor) {
  for (const name of names) registry.register(name, { ...descriptor });
}

export function registerBuiltInCommandDescriptors(registry) {
  registerMany(registry, ['find', 'count', 'distinct', 'dbStats', 'collStats'], {
    category: 'read', read: true, retryableRead: true, supportsSession: true, idempotent: true,
    cache: { readable: true, tags: ['namespace'] },
  });
  registerMany(registry, ['listCollections', 'listIndexes'], {
    category: 'read', read: true, retryableRead: true, cursor: true, supportsSession: true, idempotent: true,
  });
  registry.register('aggregate', {
    category: 'read', read: true, retryableRead: true, cursor: true, supportsSession: true, idempotent: true,
    metadata: { dynamicWriteClassification: true },
  });
  registry.register('getMore', { category: 'read', read: true, cursor: true, cursorContinuation: true, supportsSession: true, idempotent: false });
  registry.register('killCursors', { category: 'administrative', cursorContinuation: true, supportsSession: true, idempotent: true });
  registerMany(registry, ['insert', 'update', 'delete', 'findAndModify'], {
    category: 'write', write: true, retryableWrite: true, supportsSession: true, requiresPrimary: true, outcomeSensitive: true,
    cache: { invalidate: ['namespace'] },
  });
  registerMany(registry, ['create', 'drop', 'createIndexes', 'dropIndexes', 'renameCollection', 'collMod', 'createUser', 'dropUser', 'mapReduce'], {
    category: 'ddl', write: true, ddl: true, supportsSession: true, requiresPrimary: true, outcomeSensitive: true,
    cache: { invalidate: ['namespace', 'schema'] },
  });
  registry.register('commitTransaction', { category: 'write', write: true, transactionCommand: true, supportsSession: true, requiresPrimary: true, outcomeSensitive: true });
  registry.register('abortTransaction', { category: 'write', write: true, transactionCommand: true, supportsSession: true, requiresPrimary: true, idempotent: true });
  registerMany(registry, ['hello', 'isMaster', 'saslStart', 'saslContinue', 'authenticate', 'getnonce'], {
    category: 'administrative', administrative: true, supportsSession: false, idempotent: true,
  });
  registry.register('endSessions', { category: 'administrative', administrative: true, supportsSession: false, idempotent: true });
  registerMany(registry, ['currentOp', 'serverStatus', 'replSetGetStatus', 'validate', 'explain'], {
    category: 'administrative', read: true, administrative: true, supportsSession: true, idempotent: true,
  });
  return registry;
}

export const defaultCommandDescriptors = new CommandDescriptorRegistry({ profile: 'compat' }).freeze();

export default CommandDescriptorRegistry;
