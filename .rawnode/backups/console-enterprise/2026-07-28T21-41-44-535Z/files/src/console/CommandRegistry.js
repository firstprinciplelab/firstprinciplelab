'use strict';

// RawNode Console command registry.
// Exact matching, provider-owned bindings, lazy resolution, deterministic
// finalization, provenance, conflict diagnostics and production freezing.

import { EventEmitter } from 'node:events';
import path from 'node:path';
import { readdir, stat } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { performance } from 'node:perf_hooks';
import { resolveConsoleCompatibilityProfile } from './compatibility/CompatibilityProfile.js';
import {
  CommandConflictError,
  CommandDiscoveryError,
  CommandUnavailableError,
} from './errors/ConsoleError.js';

export const COMMAND_TAG = 'console.command';

function isClass(value) {
  if (typeof value !== 'function') return false;
  return /^class\s/.test(Function.prototype.toString.call(value))
    || typeof value.prototype?.handle === 'function';
}
function firstToken(signature) { return String(signature || '').trim().split(/\s+/)[0] || ''; }
function normalizeName(name) { return String(name || '').trim().toLowerCase(); }
function normalizeList(value, { lower = false } = {}) {
  if (value == null || value === false) return [];
  const source = Array.isArray(value) ? value : String(value).split(',');
  const output = [];
  const seen = new Set();
  for (const item of source.flat(Infinity)) {
    let normalized = String(item ?? '').trim();
    if (!normalized) continue;
    if (lower) normalized = normalized.toLowerCase();
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    output.push(normalized);
  }
  return output;
}
function commandFromBinding(binding) {
  return String(binding || '')
    .replace(/^(?:console\.)?command\./, '')
    .replace(/\./g, ':')
    .toLowerCase();
}
function hasBinding(app, key) {
  for (const target of [app, app?.container]) {
    try { if (typeof target?.has === 'function' && target.has(key)) return true; } catch {}
    try { if (typeof target?.bound === 'function' && target.bound(key)) return true; } catch {}
  }
  return false;
}
function bindingOwner(app, key) {
  for (const target of [app, app?.container]) {
    try {
      const value = target?.bindingOwner?.(key);
      if (value) return value;
    } catch {}
  }
  return null;
}
function safeResolve(app, key, fallback = undefined) {
  for (const target of [app, app?.container]) {
    try {
      if (typeof target?.resolve === 'function') {
        const value = target.resolve(key);
        if (value !== undefined) return value;
      }
    } catch {}
  }
  return fallback;
}
async function safeResolveAsync(app, key) {
  for (const target of [app, app?.container]) {
    if (typeof target?.resolveAsync === 'function') return await target.resolveAsync(key);
    if (typeof target?.makeAsync === 'function') return await target.makeAsync(key);
  }
  for (const target of [app, app?.container]) {
    if (typeof target?.resolve === 'function') return await target.resolve(key);
  }
  return undefined;
}
function taggedKeys(app, tag = COMMAND_TAG) {
  const values = [];
  const seen = new Set();
  for (const target of [app, app?.container]) {
    try {
      const result = target?.keysTagged?.(tag) || [];
      for (const item of result) {
        if (typeof item !== 'string' || seen.has(item)) continue;
        seen.add(item);
        values.push(item);
      }
    } catch {}
  }
  return values;
}
function taggedValues(app, tag = COMMAND_TAG) {
  for (const target of [app, app?.container]) {
    try {
      const values = target?.tagged?.(tag);
      if (values && typeof values[Symbol.iterator] === 'function') return Array.from(values);
    } catch {}
  }
  return [];
}
function sourceIdentity(source) {
  if (typeof source === 'string') return `binding:${source}`;
  return source;
}
function commandCandidate(value) {
  if (!value) return false;
  if (typeof value === 'object') return typeof value.signature === 'string' && typeof value.handle === 'function';
  if (typeof value !== 'function') return false;
  return isClass(value) || (typeof value.signature === 'string' && typeof value.handle === 'function');
}
function unwrapCommand(commandLike, options = {}) {
  if (commandLike && typeof commandLike === 'object' && commandLike.command) {
    const { command, ...descriptor } = commandLike;
    return { source: command, options: { ...descriptor, ...options } };
  }
  return { source: commandLike, options };
}
function describeCommand(commandLike, app, options = {}) {
  const { source, options: supplied } = unwrapCommand(commandLike, options);
  if (source && typeof source === 'object' && typeof source.signature === 'string' && typeof source.handle === 'function') {
    return { source, probe: source, kind: 'instance', signature: String(supplied.signature || source.signature).trim(), supplied };
  }
  if (typeof source !== 'function') return null;
  const staticSignature = supplied.signature || source.signature || source.commandSignature;
  if (staticSignature) {
    return { source, probe: source, kind: isClass(source) ? 'class' : 'function', signature: String(staticSignature).trim(), supplied };
  }
  if (isClass(source) && supplied.allowConstructorProbe !== false) {
    const probe = new source(app);
    if (typeof probe?.signature === 'string' && typeof probe?.handle === 'function') {
      return { source, probe, kind: 'class', signature: String(probe.signature).trim(), supplied };
    }
  }
  return null;
}
function metadata(description, options = {}) {
  const supplied = description.supplied || options;
  const probe = description.probe;
  const signature = String(supplied.signature || description.signature || '').trim();
  const name = normalizeName(supplied.name || firstToken(signature));
  if (!name) return null;
  const outputFormats = normalizeList(supplied.outputFormats ?? probe?.outputFormats ?? ['ansi', 'plain', 'json'], { lower: true });
  return Object.freeze({
    name,
    signature: signature || name,
    description: String(supplied.description ?? probe?.description ?? description.source?.description ?? ''),
    namespace: String(supplied.namespace || (name.includes(':') ? name.split(':')[0] : 'general')),
    hidden: supplied.hidden === true || probe?.hidden === true,
    aliases: Object.freeze(normalizeList(supplied.aliases ?? probe?.aliases ?? description.source?.aliases, { lower: true })),
    deprecated: supplied.deprecated ?? probe?.deprecated ?? false,
    examples: Object.freeze(normalizeList(supplied.examples ?? probe?.examples)),
    middleware: Object.freeze([...(supplied.middleware ?? probe?.middleware ?? [])]),
    boot: supplied.boot || probe?.boot || 'application',
    requires: Object.freeze(normalizeList(supplied.requires ?? probe?.requires)),
    optional: Object.freeze(normalizeList(supplied.optional ?? probe?.optional)),
    sensitiveOptions: Object.freeze(normalizeList(supplied.sensitiveOptions ?? supplied.sensitive ?? probe?.sensitiveOptions ?? probe?.sensitive, { lower: true })),
    outputFormats: Object.freeze(outputFormats.length ? outputFormats : ['ansi', 'plain', 'json']),
    environments: Object.freeze(normalizeList(supplied.environments ?? probe?.environments, { lower: true })),
    destructive: supplied.destructive === true || probe?.destructive === true,
    lock: supplied.lock ?? probe?.lock ?? null,
    timeoutMs: Math.max(0, Number(supplied.timeoutMs ?? probe?.timeoutMs ?? 0) || 0),
    invocation: invocationMode(description, supplied),
    input: Object.freeze({ ...(probe?.input || {}), ...(supplied.input || {}) }),
    remoteAllowed: supplied.remoteAllowed !== false && probe?.remoteAllowed !== false,
    tags: Object.freeze(normalizeList(supplied.tags ?? probe?.tags, { lower: true })),
    metadata: Object.freeze({ ...(probe?.metadata || {}), ...(supplied.metadata || {}) }),
  });
}
function bindingMetadata(binding, options = {}) {
  const name = normalizeName(options.name || firstToken(options.signature) || commandFromBinding(binding));
  const description = { source: binding, probe: null, kind: 'binding', signature: String(options.signature || name), supplied: options };
  return metadata(description, options);
}
function publicSource(entry) {
  if (entry.kind === 'binding') return entry.source;
  if (entry.kind === 'module') return `${entry.sourceFile || entry.source?.file || '[module]'}#${entry.exportName || entry.source?.exportName || 'default'}`;
  if (typeof entry.source === 'function') return entry.source.name || '[anonymous function]';
  return entry.source?.constructor?.name || '[command instance]';
}

function ownString(object, key) {
  if (!object || !Object.prototype.hasOwnProperty.call(object, key)) return null;
  const value = object[key];
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

/**
 * Resolve the command-adapter mode without confusing Command#invocation(),
 * which is a runtime context accessor, with static invocation metadata.
 */
function invocationMode(description, supplied) {
  return ownString(supplied, 'invocation')
    || ownString(supplied, 'adapter')
    || ownString(description.probe, 'invocation')
    || ownString(description.probe, 'adapter')
    || ownString(description.source, 'invocation')
    || ownString(description.source, 'adapter')
    || 'auto';
}

/**
 * Clone diagnostic records without ever throwing on functions, class instances,
 * symbols, BigInt values, cyclic metadata, Maps, Sets, typed arrays, or Errors.
 * Registry diagnostics are intentionally JSON-safe snapshots, not live objects.
 */
function diagnosticClone(value, seen = new WeakMap()) {
  if (value === null || value === undefined) return value;

  const type = typeof value;
  if (type === 'string' || type === 'number' || type === 'boolean') return value;
  if (type === 'bigint') return `${value}n`;
  if (type === 'symbol') return value.description ? `[Symbol:${value.description}]` : '[Symbol]';
  if (type === 'function') return `[Function:${value.name || 'anonymous'}]`;

  if (seen.has(value)) return '[Circular]';

  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
  if (value instanceof RegExp) return value.toString();
  if (value instanceof Error) {
    const output = {
      name: value.name || 'Error',
      message: value.message || String(value),
      code: value.code ?? null,
    };
    if (value.cause !== undefined) output.cause = diagnosticClone(value.cause, seen);
    return output;
  }
  if (Buffer.isBuffer(value)) return { type: 'Buffer', data: value.toString('base64') };
  if (ArrayBuffer.isView(value)) {
    return {
      type: value.constructor?.name || 'TypedArray',
      data: Array.from(value),
    };
  }
  if (value instanceof ArrayBuffer) {
    return {
      type: 'ArrayBuffer',
      data: Array.from(new Uint8Array(value)),
    };
  }

  seen.set(value, true);

  if (Array.isArray(value)) return value.map((item) => diagnosticClone(item, seen));
  if (value instanceof Map) {
    return Array.from(value.entries(), ([key, item]) => [
      diagnosticClone(key, seen),
      diagnosticClone(item, seen),
    ]);
  }
  if (value instanceof Set) return Array.from(value, (item) => diagnosticClone(item, seen));

  const output = {};
  for (const key of Object.keys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor) continue;
    if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
      output[key] = descriptor.get ? '[Getter]' : '[Accessor]';
      continue;
    }
    output[key] = diagnosticClone(descriptor.value, seen);
  }
  return output;
}

export class CommandRegistry extends EventEmitter {
  constructor(app = null, options = {}) {
    super();
    this.app = app;
    this.profile = resolveConsoleCompatibilityProfile(options.profile || (options.strict ? 'strict' : 'compat'), options.compatibility);
    this.strict = options.strict === true || this.profile.duplicatePolicy === 'error';
    this.duplicatePolicy = normalizeDuplicatePolicy(options.duplicatePolicy || this.profile.duplicatePolicy);
    this.aliasConflictPolicy = normalizeDuplicatePolicy(options.aliasConflictPolicy || this.profile.aliasConflictPolicy || this.duplicatePolicy);
    this._entries = new Map();
    this._aliases = new Map();
    this._loadedDirectories = new Set();
    this._history = [];
    this._conflicts = [];
    this._rejected = [];
    this._state = 'collecting';
    this._revision = 0;
    this._finalizedAt = null;
    this._syncCount = 0;
    this._moduleCache = new Map();
  }

  get size() { return this._entries.size; }
  get state() { return this._state; }
  get revision() { return this._revision; }
  get finalized() { return this._state === 'finalized' || this._state === 'frozen'; }
  get frozen() { return this._state === 'frozen'; }

  setApplication(app) { this.app = app; return this; }

  add(commandLike, options = {}) {
    this._assertMutable('add', options);
    if (!commandLike) return this;
    if (typeof commandLike === 'string') return this.addBinding(commandLike, options);
    if (typeof commandLike === 'object' && typeof commandLike.binding === 'string' && !commandLike.command) {
      return this.addBinding(commandLike.binding, { ...commandLike, ...options });
    }
    // Fluent CommandDescriptor/CommandDefinitionBuilder output. Preserve its
    // static metadata while adapting the declared source to the existing V1
    // command registration contract.
    if (typeof commandLike === 'object' && !commandLike.command && commandLike.signature) {
      const descriptor = typeof commandLike.toJSON === 'function'
        ? { ...commandLike.toJSON(), source: commandLike.source }
        : commandLike;
      if (descriptor.modulePath && !descriptor.source) {
        return this.addModule(descriptor.modulePath, descriptor.exportName || 'default', { ...descriptor, ...options });
      }
      if (descriptor.source) {
        return this.add({ ...descriptor, command: descriptor.source }, options);
      }
    }
    // Static command catalogs and compiled manifests can register a module
    // descriptor without importing its implementation. Exact dispatch imports
    // only the selected module.
    if (typeof commandLike === 'object' && (commandLike.sourceFile || commandLike.modulePath) && (commandLike.signature || commandLike.name) && !commandLike.command) {
      return this.addModule(
        commandLike.sourceFile || commandLike.modulePath,
        commandLike.exportName || 'default',
        { ...commandLike, ...options },
      );
    }

    let description;
    try {
      description = describeCommand(commandLike, this.app, {
        ...options,
        allowConstructorProbe: options.allowConstructorProbe ?? this.profile.legacyConstructorProbe,
      });
    } catch (error) {
      return this._reject('probe-failed', commandLike, options, error);
    }
    if (!description) {
      return this._reject('invalid-command', commandLike, options, new TypeError('Command must expose signature and handle().'));
    }
    const meta = metadata(description, options);
    if (!meta) return this._reject('empty-name', commandLike, options, new TypeError('Command name cannot be empty.'));
    const supplied = description.supplied || options;
    this._set(meta.name, {
      kind: description.kind,
      source: description.source,
      binding: null,
      meta,
      owner: supplied.owner || 'application',
      registration: supplied.registration || supplied.registrationSource || 'direct',
      sourceFile: supplied.sourceFile || supplied.modulePath || null,
      exportName: supplied.exportName || null,
      priority: Number(supplied.priority ?? 0) || 0,
      registeredAt: supplied.registeredAt || new Date().toISOString(),
    });
    return this;
  }

  addMany(commands = [], options = {}) {
    for (const command of commands || []) this.add(command, options);
    return this;
  }

  addModule(sourceFile, exportName = 'default', options = {}) {
    this._assertMutable('addModule', options);
    const file = path.resolve(String(sourceFile || ''));
    const name = normalizeName(options.name || firstToken(options.signature));
    if (!file || !name) {
      return this._reject('invalid-module-command', { sourceFile, exportName }, options, new TypeError('Manifest module commands require sourceFile and signature/name.'));
    }
    const meta = bindingMetadata(`module:${file}#${exportName}`, { ...options, name, signature: options.signature || name });
    this._set(name, {
      kind: 'module',
      source: Object.freeze({ file, exportName: exportName || 'default' }),
      binding: null,
      meta,
      owner: options.owner || 'manifest',
      registration: options.registration || options.registrationSource || 'compiled-manifest',
      sourceFile: file,
      exportName: exportName || 'default',
      priority: Number(options.priority ?? 80) || 0,
      registeredAt: options.registeredAt || new Date().toISOString(),
    });
    return this;
  }

  addBinding(binding, options = {}) {
    this._assertMutable('addBinding', options);
    const source = String(binding || '').trim();
    if (!source) return this._reject('empty-binding', binding, options, new TypeError('Command binding cannot be empty.'));
    const meta = bindingMetadata(source, options);
    if (!meta) return this._reject('empty-name', binding, options, new TypeError('Command name cannot be empty.'));
    this._set(meta.name, {
      kind: 'binding',
      source,
      binding: source,
      meta,
      owner: options.owner || bindingOwner(this.app, source) || 'provider',
      registration: options.registration || options.registrationSource || 'container-tag',
      sourceFile: options.sourceFile || options.modulePath || null,
      exportName: options.exportName || null,
      priority: Number(options.priority ?? 100) || 0,
      registeredAt: options.registeredAt || new Date().toISOString(),
    });
    return this;
  }

  remove(nameOrAlias) {
    this._assertMutable('remove');
    const canonical = this.resolveName(nameOrAlias);
    if (!canonical) return false;
    const entry = this._entries.get(canonical);
    if (!entry) return false;
    this._removeAliases(entry);
    this._entries.delete(canonical);
    this._record('removed', canonical, { owner: entry.owner });
    this._touch();
    this.emit('removed', this._publicEntry(entry));
    return true;
  }

  clear(options = {}) {
    this._assertMutable('clear', options);
    this._entries.clear();
    this._aliases.clear();
    this._record('registry-cleared', 'registry');
    this._touch();
    return this;
  }

  has(nameOrAlias) { return !!this.resolveName(nameOrAlias); }
  resolveName(nameOrAlias) {
    const name = normalizeName(nameOrAlias);
    if (!name) return null;
    if (this._entries.has(name)) return name;
    return this._aliases.get(name) || null;
  }
  get(nameOrAlias) {
    const canonical = this.resolveName(nameOrAlias);
    return canonical ? this._entries.get(canonical) || null : null;
  }

  list({ includeHidden = false, namespace = null, detailed = false } = {}) {
    return Array.from(this._entries.values())
      .filter((entry) => includeHidden || !entry.meta.hidden)
      .filter((entry) => !namespace || entry.meta.namespace === namespace)
      .map((entry) => detailed ? this._publicEntry(entry) : cloneMeta(entry.meta))
      .sort((left, right) => left.name.localeCompare(right.name));
  }

  groups(options = {}) {
    const grouped = Object.create(null);
    for (const meta of this.list(options)) (grouped[meta.namespace || 'general'] ||= []).push(meta);
    return grouped;
  }

  resolve(nameOrAlias, app = this.app) {
    const entry = this.get(nameOrAlias);
    return entry ? this._materializeSync(entry, app) : null;
  }

  async resolveAsync(nameOrAlias, app = this.app) {
    const entry = this.get(nameOrAlias);
    if (!entry) return null;
    if (entry.kind === 'module') {
      try {
        const cacheKey = `${entry.source.file}#${entry.source.exportName}`;
        let value = this._moduleCache.get(cacheKey);
        if (!value) {
          const module = await import(pathToFileURL(entry.source.file).href);
          value = module[entry.source.exportName]
            ?? (entry.source.exportName === 'default' ? module.default : undefined);
          if (!value) throw new Error(`Export [${entry.source.exportName}] was not found.`);
          this._moduleCache.set(cacheKey, value);
        }
        return await this._materializeResolvedAsync(value, entry, app);
      } catch (cause) {
        throw new CommandUnavailableError(entry.meta.name, {
          module: entry.source.file,
          exportName: entry.source.exportName,
          cause: cause?.message || String(cause),
        });
      }
    }
    if (entry.kind !== 'binding') return this._materializeSync(entry, app);
    let value;
    try { value = await safeResolveAsync(app, entry.source); }
    catch (cause) {
      throw new CommandUnavailableError(entry.meta.name, {
        binding: entry.source,
        cause: cause?.message || String(cause),
      });
    }
    return await this._materializeResolvedAsync(value, entry, app);
  }

  parse(nameOrAlias, inputArgs = [], app = this.app) {
    const command = this.resolve(nameOrAlias, app);
    if (!command) return null;
    if (typeof command.parse === 'function') {
      const canonical = this.resolveName(nameOrAlias);
      const argv = [...inputArgs];
      if (!argv.length) argv.push(canonical);
      else argv[0] = canonical;
      command.parse(argv);
    }
    return command;
  }

  async discover(directory, options = {}) {
    this._assertMutable('discover', options);
    const root = path.resolve(String(directory || ''));
    let information;
    try { information = await stat(root); }
    catch (error) {
      if (error?.code !== 'ENOENT') this._discoveryFailure(root, error, options);
      else this._record('discovery-skipped', root, { reason: 'missing' });
      return this;
    }
    if (!information.isDirectory()) return this;
    if (this._loadedDirectories.has(root) && options.once !== false) return this;
    this._loadedDirectories.add(root);

    const stack = [root];
    let processed = 0;
    const budgetMs = Math.max(1, Number(options.cooperativeBudgetMs) || 6);
    const maxPerSlice = Math.max(1, Number(options.maxPerSlice) || 64);
    let sliceStart = performance.now();

    while (stack.length) {
      if (options.signal?.aborted) throw options.signal.reason || new Error('Command discovery aborted.');
      const current = stack.pop();
      let entries;
      try { entries = await readdir(current, { withFileTypes: true }); }
      catch (error) { this._discoveryFailure(current, error, options); continue; }
      entries.sort((left, right) => left.name.localeCompare(right.name));
      for (const item of entries) {
        const absolute = path.join(current, item.name);
        if (item.isDirectory()) {
          if (options.recursive !== false) stack.push(absolute);
          continue;
        }
        if (!item.isFile() || !/\.(?:mjs|js)$/i.test(item.name) || /(?:^_|\.test\.|\.spec\.)/i.test(item.name)) continue;
        try {
          const module = await import(pathToFileURL(absolute).href);
          let accepted = 0;
          for (const [exportName, exported] of Object.entries(module)) {
            if (!commandCandidate(exported)) continue;
            const before = this.size;
            this.add(exported, {
              sourceFile: absolute,
              exportName,
              registration: 'discovery',
              owner: options.owner || 'application.discovery',
              priority: Number(options.priority ?? 50),
              strict: options.strict,
            });
            if (this.size > before) accepted++;
          }
          this._record('module-discovered', absolute, { accepted });
        } catch (error) {
          this._discoveryFailure(absolute, error, options);
        }
        processed++;
        if (processed % maxPerSlice === 0 || performance.now() - sliceStart >= budgetMs) {
          await new Promise((resolve) => setImmediate(resolve));
          sliceStart = performance.now();
        }
      }
    }
    return this;
  }

  async syncFromContainer(app = this.app, options = {}) {
    this._assertMutable('syncFromContainer', {
      allowFinalizedRefresh: options.allowFinalizedRefresh,
      force: options.force,
    });
    if (!app) return this;
    this.app = app;

    const includeProviderCommands = options.includeProviderCommands !== false;
    const includeTagged = options.includeTagged !== false;
    const includeConfigured = options.includeConfigured !== false;

    if (includeProviderCommands) {
      const listed = safeResolve(app, 'console.commands', null);
      if (Array.isArray(listed)) {
        this.addMany(listed, {
          owner: 'rawnode.console',
          registration: 'console.commands',
          priority: 10,
          allowFinalizedRefresh: options.allowFinalizedRefresh,
          force: options.force,
        });
      }
    }

    const configuredBindings = includeConfigured ? normalizeList(options.bindings) : [];
    for (const binding of configuredBindings) {
      this.addBinding(binding, {
        owner: bindingOwner(app, binding) || 'configuration',
        registration: 'configured-binding',
        priority: 90,
        allowFinalizedRefresh: options.allowFinalizedRefresh,
        force: options.force,
      });
    }

    const tag = options.tag || COMMAND_TAG;
    const keys = includeTagged ? taggedKeys(app, tag) : [];
    for (const key of keys) {
      this.addBinding(key, {
        signature: commandFromBinding(key),
        owner: bindingOwner(app, key) || 'provider',
        registration: 'container-tag',
        priority: 100,
        allowFinalizedRefresh: options.allowFinalizedRefresh,
        force: options.force,
      });
    }

    // Compatibility fallback for containers that expose tagged() but not
    // keysTagged(). It is deliberately disabled when includeTagged is false and
    // never used while key-level registration is available, avoiding eager
    // construction of every provider-owned service.
    if (includeTagged && !keys.length && options.resolveFallback !== false) {
      for (const value of taggedValues(app, tag)) {
        if (!commandCandidate(value)) continue;
        this.add(value, {
          owner: 'provider',
          registration: 'resolved-container-tag',
          priority: 100,
          allowFinalizedRefresh: options.allowFinalizedRefresh,
          force: options.force,
        });
      }
    }

    this._syncCount++;
    this._record('container-synchronized', tag, {
      taggedBindingCount: keys.length,
      configuredBindingCount: configuredBindings.length,
      providerCommands: includeProviderCommands,
      taggedCommands: includeTagged,
      syncCount: this._syncCount,
    });
    return this;
  }

  async finalize(options = {}) {
    if (this._state === 'frozen') return this;
    if (this._state === 'finalizing') return this;
    this._state = 'finalizing';
    try {
      if (options.app || this.app) {
        await this.syncFromContainer(options.app || this.app, {
          bindings: options.bindings,
          tag: options.tag,
          resolveFallback: options.resolveFallback,
          includeProviderCommands: options.includeProviderCommands,
          includeTagged: options.includeTagged,
          includeConfigured: options.includeConfigured,
          allowFinalizedRefresh: true,
        });
      }
      for (const directory of normalizeList(options.discoverPaths)) {
        await this.discover(directory, { ...(options.discover || {}), allowFinalizedRefresh: true });
      }
      const validation = this.check({ validateBindings: options.validateBindings !== false });
      if (!validation.ok && (options.failOnError === true || this.profile.failOnUnresolvableBinding)) {
        throw new CommandUnavailableError('registry', validation);
      }
      this._finalizedAt = new Date().toISOString();
      this._state = options.freeze === true || this.profile.freezeAfterFinalize ? 'frozen' : 'finalized';
      this._record('registry-finalized', 'registry', {
        state: this._state,
        commandCount: this.size,
        aliasCount: this._aliases.size,
        revision: this.revision,
      });
      this.emit('finalized', this.snapshot());
      return this;
    } catch (error) {
      this._state = 'collecting';
      this._record('registry-finalization-failed', 'registry', { message: error?.message || String(error) });
      throw error;
    }
  }

  freeze() {
    if (this._state !== 'frozen') {
      this._state = 'frozen';
      this._record('registry-frozen', 'registry', { commandCount: this.size });
    }
    return this;
  }

  async refresh(app = this.app, options = {}) {
    if (this._state === 'frozen' && !options.force) return this;
    const previous = this._state;
    this._state = 'collecting';
    try {
      await this.syncFromContainer(app, { ...options, allowFinalizedRefresh: true });
    } finally {
      this._state = previous === 'frozen' ? 'frozen' : previous === 'finalized' ? 'finalized' : 'collecting';
    }
    return this;
  }

  refreshFromContainer(app = this.app, options = {}) { return this.refresh(app, options); }

  loadManifest(manifest, options = {}) {
    this._assertMutable('loadManifest', options);
    const commands = Array.isArray(manifest?.commands) ? manifest.commands : [];
    for (const descriptor of commands) {
      const common = {
        ...descriptor,
        registration: 'compiled-manifest',
        owner: descriptor.owner || 'manifest',
        priority: Number(descriptor.priority ?? 80),
        allowFinalizedRefresh: options.allowFinalizedRefresh,
      };
      if (descriptor?.binding) this.addBinding(descriptor.binding, common);
      else if (descriptor?.sourceFile) this.addModule(descriptor.sourceFile, descriptor.exportName || 'default', common);
    }
    this._record('manifest-loaded', 'manifest', { commandCount: commands.length });
    return this;
  }

  inspect(nameOrAlias) {
    const requested = normalizeName(nameOrAlias);
    const entry = this.get(requested);
    if (!entry) return null;
    const canonical = entry.meta.name;
    const metadataValue = this._publicEntry(entry);
    return {
      ...metadataValue,
      requested,
      canonical,
      available: true,
      found: true,
      resolvable: entry.kind !== 'binding' || hasBinding(this.app, entry.source),
      metadata: metadataValue,
      history: this._history
        .filter((record) => record.target === canonical || record.details?.name === canonical)
        .map((record) => diagnosticClone(record)),
    };
  }

  why(nameOrAlias) {
    const requested = normalizeName(nameOrAlias);
    const canonical = this.resolveName(requested);
    const entry = canonical ? this._entries.get(canonical) : null;
    const history = this._history.filter((record) => (
      record.target === requested
      || record.target === canonical
      || record.details?.name === canonical
      || record.details?.binding === nameOrAlias
    )).map((record) => diagnosticClone(record));
    const selected = entry ? this._publicEntry(entry) : null;
    const steps = entry ? [
      {
        source: entry.registration,
        binding: entry.binding,
        owner: entry.owner,
        selected: true,
        priority: entry.priority,
      },
      ...history.map((record) => ({
        source: record.action,
        binding: record.details?.binding || null,
        owner: record.details?.owner || null,
        at: record.at,
      })),
    ] : [];
    return {
      requested,
      canonical: canonical || null,
      available: !!entry,
      found: !!entry,
      command: entry ? { canonical, requested, ...selected, metadata: selected } : null,
      selected,
      suggestions: entry ? [] : this.suggest(requested),
      steps,
      conflicts: this._conflicts
        .filter((conflict) => conflict.name === (canonical || requested))
        .map((value) => diagnosticClone(value)),
      rejections: this._rejected
        .filter((record) => normalizeName(record.name) === (canonical || requested) || record.binding === nameOrAlias)
        .map((value) => diagnosticClone(value)),
      history,
    };
  }

  check(options = {}) {
    const unresolved = [];
    for (const entry of this._entries.values()) {
      if (entry.kind === 'binding' && options.validateBindings !== false && !hasBinding(this.app, entry.source)) {
        unresolved.push({ name: entry.meta.name, binding: entry.source, owner: entry.owner });
      }
    }
    const conflicts = this.conflicts();
    const rejections = this.rejections();
    const conflictErrors = this.duplicatePolicy === 'error' || this.aliasConflictPolicy === 'error' ? conflicts : [];
    const issues = [
      ...unresolved.map((item) => ({
        level: 'error', code: 'CONSOLE_BINDING_UNRESOLVED',
        command: item.name, binding: item.binding, owner: item.owner,
      })),
      ...conflictErrors.map((item) => ({
        level: 'error', code: item.alias ? 'CONSOLE_ALIAS_CONFLICT' : 'CONSOLE_COMMAND_CONFLICT',
        command: item.name,
      })),
      ...rejections.map((item) => ({
        level: this.strict ? 'error' : 'warning', code: 'CONSOLE_COMMAND_REJECTED',
        command: item.name, file: item.sourceFile, reason: item.reason,
      })),
    ];
    return {
      ok: !issues.some((item) => item.level === 'error'),
      state: this._state,
      revision: this._revision,
      commands: this.size,
      aliases: this._aliases.size,
      commandCount: this.size,
      aliasCount: this._aliases.size,
      taggedBindings: taggedKeys(this.app, options.tag || COMMAND_TAG).length,
      conflicts,
      rejections,
      conflictCount: conflicts.length,
      rejectionCount: rejections.length,
      unresolved,
      issues,
      // Previous enterprise drafts exposed these names; preserve them.
      conflictEntries: conflicts,
      rejectionEntries: rejections,
    };
  }

  graph(nameOrAlias = null) {
    const entries = nameOrAlias ? [this.get(nameOrAlias)].filter(Boolean) : Array.from(this._entries.values());
    return entries.map((entry) => ({
      command: entry.meta.name,
      aliases: [...entry.meta.aliases],
      kind: entry.kind,
      source: publicSource(entry),
      binding: entry.binding,
      owner: entry.owner,
      registration: entry.registration,
      priority: entry.priority,
      boot: entry.meta.boot,
      requires: [...entry.meta.requires],
      optional: [...entry.meta.optional],
      middleware: entry.meta.middleware.map((item) => typeof item === 'string' ? item : item?.name || '[function]'),
    }));
  }

  suggest(name, options = {}) {
    const requested = normalizeName(name);
    if (!requested) return [];
    const limit = Math.max(1, Number(typeof options === 'number' ? options : options.limit) || 5);
    const candidates = Array.from(new Set([...this._entries.keys(), ...this._aliases.keys()]));
    return candidates
      .map((candidate) => ({ candidate, score: levenshtein(requested, candidate) }))
      .sort((left, right) => left.score - right.score || left.candidate.localeCompare(right.candidate))
      .filter((item) => item.score <= Math.max(3, Math.floor(requested.length / 2)))
      .slice(0, limit)
      .map((item) => item.candidate);
  }

  conflicts() { return this._conflicts.map((value) => diagnosticClone(value)); }
  rejections() { return this._rejected.map((value) => diagnosticClone(value)); }
  history(options = {}) {
    const limit = Math.max(0, Number(options.limit) || this._history.length);
    return this._history.slice(-limit).map((value) => diagnosticClone(value));
  }

  snapshot() {
    return {
      schemaVersion: 2,
      state: this._state,
      revision: this._revision,
      finalizedAt: this._finalizedAt,
      commandCount: this.size,
      aliasCount: this._aliases.size,
      syncCount: this._syncCount,
      commands: this.list({ includeHidden: true, detailed: true }),
      conflicts: this.conflicts(),
      rejected: this.rejections(),
      loadedDirectories: [...this._loadedDirectories],
    };
  }

  _materializeSync(entry, app) {
    if (entry.kind === 'module') {
      throw new CommandUnavailableError(entry.meta.name, { module: entry.source.file, cause: 'Module commands require asynchronous resolution.' });
    }
    if (entry.kind === 'binding') {
      let value;
      try {
        value = app?.resolve?.(entry.source) ?? app?.container?.resolve?.(entry.source);
      } catch (cause) {
        throw new CommandUnavailableError(entry.meta.name, {
          binding: entry.source,
          cause: cause?.message || String(cause),
        });
      }
      return this._materializeResolvedSync(value, entry, app);
    }
    if (entry.kind === 'class') return new entry.source(app);
    if (entry.kind === 'instance') {
      if (entry.source && typeof entry.source === 'object' && !entry.source.app) entry.source.app = app;
      return entry.source;
    }
    if (entry.kind === 'function') return entry.source;
    throw new CommandUnavailableError(entry.meta.name, { kind: entry.kind });
  }

  _materializeResolvedSync(value, entry, app) {
    if (value && typeof value.then === 'function') {
      throw new CommandUnavailableError(entry.meta.name, { binding: entry.source, cause: 'Binding requires asynchronous resolution.' });
    }
    if (isClass(value)) return new value(app);
    if (typeof value === 'function' && typeof value.handle !== 'function' && !value.signature) {
      const produced = value(app);
      if (produced && typeof produced.then === 'function') {
        throw new CommandUnavailableError(entry.meta.name, { binding: entry.source, cause: 'Command factory requires asynchronous resolution.' });
      }
      return isClass(produced) ? new produced(app) : produced;
    }
    if (value && typeof value === 'object' && !value.app) value.app = app;
    if (!value) throw new CommandUnavailableError(entry.meta.name, { binding: entry.source });
    return value;
  }

  async _materializeResolvedAsync(value, entry, app) {
    value = await value;
    if (isClass(value)) return new value(app);
    if (typeof value === 'function' && typeof value.handle !== 'function' && !value.signature) {
      const produced = await value(app);
      return isClass(produced) ? new produced(app) : produced;
    }
    if (value && typeof value === 'object' && !value.app) value.app = app;
    if (!value) throw new CommandUnavailableError(entry.meta.name, { binding: entry.source });
    return value;
  }

  _set(name, entry) {
    const canonical = normalizeName(name);
    if (!canonical) return this._reject('empty-name', entry.source, {}, new TypeError('Command name cannot be empty.'));
    const existing = this._entries.get(canonical);
    if (existing && existing.kind === entry.kind && sourceIdentity(existing.source) === sourceIdentity(entry.source)) {
      this._record('registration-idempotent', canonical, { owner: entry.owner, binding: entry.binding });
      return this;
    }

    if (existing) {
      // Module providers are authoritative for their own commands. RawNode keeps
      // several historical console-owned implementations as compatibility
      // fallbacks; a tagged provider binding may replace those deliberately,
      // even in strict mode, without being treated as an application conflict.
      const providerOverride = isProviderOverride(existing, entry);
      if (providerOverride) {
        this._removeAliases(existing);
        this._entries.set(canonical, entry);
        for (const alias of entry.meta.aliases) this._aliases.set(alias, canonical);
        this._record('provider-binding-selected', canonical, {
          previousOwner: existing.owner,
          owner: entry.owner,
          binding: entry.binding,
          priority: entry.priority,
        });
        this._touch();
        this.emit('registered', this._publicEntry(entry));
        return this;
      }

      const conflict = {
        name: canonical,
        existing: this._publicEntry(existing),
        incoming: this._publicEntry(entry),
        policy: this.duplicatePolicy,
        at: new Date().toISOString(),
      };
      this._conflicts.push(conflict);
      this._record('registration-conflict', canonical, conflict);
      if (this.duplicatePolicy === 'error') throw new CommandConflictError(canonical, conflict);
      if (this.duplicatePolicy === 'ignore') return this;
      if (this.duplicatePolicy === 'priority' && existing.priority > entry.priority) return this;
      this._removeAliases(existing);
    }

    this._entries.set(canonical, entry);
    for (const alias of entry.meta.aliases) {
      if (!alias || alias === canonical) continue;
      const owner = this._aliases.get(alias);
      if (owner && owner !== canonical) {
        const conflict = {
          name: alias,
          alias: true,
          existing: owner,
          incoming: canonical,
          policy: this.aliasConflictPolicy,
          at: new Date().toISOString(),
        };
        this._conflicts.push(conflict);
        this._record('alias-conflict', alias, conflict);
        if (this.aliasConflictPolicy === 'error') throw new CommandConflictError(alias, conflict);
        if (this.aliasConflictPolicy === 'ignore') continue;
        if (this.aliasConflictPolicy === 'priority') {
          const current = this._entries.get(owner);
          if (current && current.priority > entry.priority) continue;
        }
      }
      this._aliases.set(alias, canonical);
    }

    this._record(existing ? 'registration-replaced' : 'registered', canonical, {
      name: canonical,
      owner: entry.owner,
      binding: entry.binding,
      registration: entry.registration,
      priority: entry.priority,
    });
    this._touch();
    this.emit('registered', this._publicEntry(entry));
    return this;
  }

  _publicEntry(entry) {
    return {
      ...cloneMeta(entry.meta),
      kind: entry.kind,
      source: publicSource(entry),
      binding: entry.binding,
      owner: entry.owner,
      registrationSource: entry.registration,
      registration: entry.registration,
      sourceFile: entry.sourceFile,
      exportName: entry.exportName,
      priority: entry.priority,
      registeredAt: entry.registeredAt,
    };
  }

  _removeAliases(entry) {
    for (const alias of entry?.meta?.aliases || []) {
      if (this._aliases.get(alias) === entry.meta.name) this._aliases.delete(alias);
    }
  }

  _reject(reason, commandLike, options, error) {
    const record = {
      at: new Date().toISOString(),
      reason,
      name: options?.name || options?.signature || commandLike?.signature || commandLike?.name || null,
      binding: options?.binding || (typeof commandLike === 'string' ? commandLike : null),
      sourceFile: options?.sourceFile || null,
      error: {
        name: error?.name || 'Error',
        message: error?.message || String(error),
        code: error?.code || null,
      },
    };
    this._rejected.push(record);
    this._record('registration-rejected', normalizeName(record.name), record);
    if (this.strict || options?.strict === true) throw error;
    return this;
  }

  _discoveryFailure(file, cause, options) {
    const error = new CommandDiscoveryError(file, cause);
    this._rejected.push({
      at: new Date().toISOString(),
      reason: 'discovery-failed',
      sourceFile: file,
      error: error.toJSON(),
    });
    this._record('discovery-failed', file, { error: error.toJSON() });
    this.emit('discoveryError', error);
    if (options.failOnError === true || this.profile.failOnDiscoveryError) throw error;
  }

  _record(action, target, details = {}) {
    this._history.push({
      sequence: this._history.length + 1,
      at: new Date().toISOString(),
      action,
      target,
      details,
    });
    if (this._history.length > 10_000) this._history.splice(0, this._history.length - 10_000);
  }
  _touch() { this._revision++; }
  _assertMutable(operation, options = {}) {
    if (this._state === 'frozen' && !options.force) {
      throw new CommandConflictError(operation, { state: this._state, message: 'Registry is frozen.' });
    }
    if (this._state === 'finalized' && !this.profile.allowLateRegistration && !options.allowFinalizedRefresh) {
      throw new CommandConflictError(operation, { state: this._state, message: 'Late command registration is disabled.' });
    }
  }
}


function isProviderOverride(existing, incoming) {
  const fallbackRegistrations = new Set(['builtin', 'kernel-compat', 'console.commands']);
  const providerRegistrations = new Set(['container-tag', 'configured-binding', 'compiled-manifest']);
  return fallbackRegistrations.has(existing.registration)
    && providerRegistrations.has(incoming.registration)
    && incoming.kind === 'binding'
    && incoming.priority >= existing.priority;
}

function cloneMeta(meta) {
  return {
    ...meta,
    aliases: [...meta.aliases],
    examples: [...meta.examples],
    middleware: [...meta.middleware],
    requires: [...meta.requires],
    optional: [...meta.optional],
    sensitiveOptions: [...meta.sensitiveOptions],
    outputFormats: [...meta.outputFormats],
    environments: [...meta.environments],
    input: { ...(meta.input || {}) },
    remoteAllowed: meta.remoteAllowed !== false,
    tags: [...(meta.tags || [])],
    metadata: { ...meta.metadata },
  };
}
function normalizeDuplicatePolicy(value) {
  const policy = String(value || 'replace').toLowerCase();
  if (['ignore', 'replace', 'priority', 'error'].includes(policy)) return policy;
  if (policy === 'warn-replace') return 'replace';
  return 'replace';
}
function levenshtein(a, b) {
  const left = String(a);
  const right = String(b);
  const row = Array.from({ length: right.length + 1 }, (_value, index) => index);
  for (let i = 1; i <= left.length; i++) {
    let previous = row[0];
    row[0] = i;
    for (let j = 1; j <= right.length; j++) {
      const current = row[j];
      row[j] = Math.min(
        row[j] + 1,
        row[j - 1] + 1,
        previous + (left[i - 1] === right[j - 1] ? 0 : 1),
      );
      previous = current;
    }
  }
  return row[right.length];
}

export default CommandRegistry;
