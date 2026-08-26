'use strict';

import path from 'node:path';
import { readdir, stat } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { CommandDescriptor } from './contracts/CommandDescriptor.js';
import {
  bindingToCommandName,
  firstToken,
  normalizeName,
  safeResolve,
  safeResolveAsync,
  uniqueStrings,
} from './support/values.js';

const COMMAND_TAG = 'console.command';

function isClass(value) {
  if (typeof value !== 'function') return false;
  return /^class\s/.test(Function.prototype.toString.call(value))
    || typeof value.prototype?.handle === 'function';
}
function commandObject(value) {
  return !!value && typeof value === 'object' && typeof value.handle === 'function';
}
function classMetadata(CommandLike) {
  if (typeof CommandLike !== 'function') return {};
  return CommandLike.command || CommandLike.definition || CommandLike.meta || {
    name: CommandLike.name && CommandLike.name !== 'Command' ? undefined : undefined,
    signature: CommandLike.signature,
    description: CommandLike.description,
    aliases: CommandLike.aliases,
    boot: CommandLike.boot,
    requires: CommandLike.requires,
    optional: CommandLike.optional,
    processMode: CommandLike.processMode,
    allowTransportStart: CommandLike.allowTransportStart,
    allowTransportAutoStart: CommandLike.allowTransportAutoStart,
    allowBackgroundStart: CommandLike.allowBackgroundStart,
    allowBackgroundAutoStart: CommandLike.allowBackgroundAutoStart,
  };
}
function probeClass(CommandLike, app, allowed = true) {
  if (!allowed || !isClass(CommandLike)) return null;
  try {
    const value = new CommandLike(app);
    return commandObject(value) || typeof value?.signature === 'string' ? value : null;
  } catch { return null; }
}
function descriptorFrom(commandLike, options = {}, app = null) {
  if (commandLike instanceof CommandDescriptor) return new CommandDescriptor({ ...commandLike.toJSON(), ...options });
  if (commandLike && typeof commandLike === 'object' && commandLike.meta instanceof CommandDescriptor) {
    return new CommandDescriptor({ ...commandLike.meta.toJSON(), ...options });
  }

  const nested = commandLike?.command;
  if (nested && (typeof nested === 'function' || typeof nested === 'object')) {
    return descriptorFrom(nested, { ...commandLike, ...options }, app);
  }

  let inferred = {};
  if (typeof commandLike === 'function') {
    inferred = classMetadata(commandLike);
    if (!inferred?.signature && !inferred?.name) {
      const probe = probeClass(commandLike, app, options.allowConstructorProbe !== false);
      if (probe) inferred = {
        signature: probe.signature,
        description: probe.description,
        aliases: probe.aliases,
        hidden: probe.hidden,
        boot: probe.boot,
        requires: probe.requires,
        optional: probe.optional,
        processMode: probe.processMode,
        allowTransportStart: probe.allowTransportStart,
        allowTransportAutoStart: probe.allowTransportAutoStart,
        allowBackgroundStart: probe.allowBackgroundStart,
        allowBackgroundAutoStart: probe.allowBackgroundAutoStart,
      };
    }
  } else if (commandObject(commandLike) || commandLike?.signature || commandLike?.name) inferred = commandLike;

  const sourceFile = options.sourceFile || options.modulePath || inferred.sourceFile || inferred.modulePath || null;
  const binding = options.binding || inferred.binding || null;
  const signature = String(options.signature || inferred.signature || options.name || inferred.name || '').trim();
  const name = normalizeName(options.name || inferred.name || firstToken(signature) || (binding ? bindingToCommandName(binding) : ''));
  if (!name) return null;

  return new CommandDescriptor({
    ...inferred,
    ...options,
    name,
    signature: signature || name,
    sourceFile,
    modulePath: sourceFile,
    binding,
    source: sourceFile || binding || commandLike,
    registrationSource: options.registrationSource || options.registration || inferred.registrationSource || inferred.registration || 'manual',
  });
}
function entryKind(commandLike, descriptor) {
  if (descriptor.binding) return 'binding';
  if (descriptor.sourceFile || descriptor.modulePath) return 'module';
  if (isClass(commandLike)) return 'class';
  if (commandObject(commandLike)) return 'instance';
  if (typeof commandLike === 'function') return 'function';
  return 'descriptor';
}
function ownerOf(app, key) {
  for (const target of [app, app?.container]) {
    try { const value = target?.bindingOwner?.(key); if (value) return value; } catch {}
  }
  return null;
}
function bindingExists(app, key) {
  for (const target of [app, app?.container]) {
    try { if (target?.has?.(key) || target?.bound?.(key)) return true; } catch {}
  }
  return false;
}
function taggedKeys(app, tag) {
  const output = new Set();
  for (const target of [app, app?.container]) {
    try { for (const key of target?.keysTagged?.(tag) || []) output.add(key); } catch {}
  }
  return [...output];
}
function taggedValues(app, tag) {
  const output = [];
  const seen = new Set();
  for (const target of [app, app?.container]) {
    for (const method of ['tagged', 'resolveTagged', 'getTagged', 'makeTagged']) {
      try {
        const values = target?.[method]?.(tag);
        for (const item of Array.isArray(values) ? values : values == null ? [] : [values]) {
          if (seen.has(item)) continue;
          seen.add(item); output.push(item);
        }
      } catch {}
    }
  }
  return output;
}
async function bindingDescriptorOptions(app, binding, defaults = {}) {
  let resolved = null;
  try { resolved = await safeResolveAsync(app, binding, null); } catch {}
  if (resolved == null) return { ...defaults, binding };

  const descriptor = descriptorFrom(resolved, {
    ...defaults,
    binding,
    allowConstructorProbe: defaults.allowConstructorProbe !== false,
  }, app);
  if (!descriptor) return { ...defaults, binding };

  return {
    ...descriptor.toJSON(),
    ...defaults,
    binding,
    name: descriptor.name,
    signature: descriptor.signature,
    aliases: descriptor.aliases,
    boot: descriptor.boot,
    requires: descriptor.requires,
    optional: descriptor.optional,
    processMode: descriptor.processMode,
    allowTransportStart: descriptor.allowTransportStart,
    allowTransportAutoStart: descriptor.allowTransportAutoStart,
    allowBackgroundStart: descriptor.allowBackgroundStart,
    allowBackgroundAutoStart: descriptor.allowBackgroundAutoStart,
  };
}
function normalizePolicy(value, fallback = 'priority') {
  const policy = String(value || fallback).trim().toLowerCase();
  return ['error', 'first', 'last', 'priority'].includes(policy) ? policy : fallback;
}

export class CommandRegistry {
  constructor(app = null, options = {}) {
    this.app = app;
    this.profile = options.compatibility || options.profile || {};
    this.strict = options.strict === true;
    this.duplicatePolicy = normalizePolicy(options.duplicatePolicy || this.profile.duplicatePolicy, 'priority');
    this.aliasConflictPolicy = normalizePolicy(options.aliasConflictPolicy || this.profile.aliasConflictPolicy, this.duplicatePolicy);
    this._entries = new Map();
    this._aliases = new Map();
    this._loadedDirectories = new Set();
    this._conflicts = [];
    this._rejections = [];
    this.revision = 0;
    this.state = 'mutable';
    this.finalized = false;
    this.frozen = false;
  }

  get size() { return this._entries.size; }
  setApplication(app) { this.app = app; return this; }

  add(commandLike, options = {}) {
    if (!commandLike) return this;
    if (this.frozen && options.force !== true) throw new Error('[console] Command registry is frozen.');
    if (typeof commandLike === 'string') return this.addBinding(commandLike, options);
    const descriptor = descriptorFrom(commandLike, options, this.app);
    if (!descriptor) {
      const message = '[console] Command must expose a name/signature or binding.';
      this._rejections.push({ reason: 'invalid-command', message, source: options.sourceFile || null });
      if (this.strict) throw new TypeError(message);
      return this;
    }
    const entry = {
      kind: entryKind(commandLike, descriptor),
      source: descriptor.binding || descriptor.sourceFile || commandLike,
      meta: descriptor,
      loaded: null,
      loadPromise: null,
    };
    this._set(descriptor.name, entry, options);
    return this;
  }

  addMany(commands = [], options = {}) {
    for (const command of commands || []) this.add(command, options);
    return this;
  }

  addBinding(binding, options = {}) {
    return this.add({
      ...options,
      binding: String(binding),
      name: options.name || firstToken(options.signature) || bindingToCommandName(binding),
      signature: options.signature || options.name || bindingToCommandName(binding),
    }, { ...options, binding: String(binding), allowConstructorProbe: false });
  }

  remove(nameOrAlias) {
    if (this.frozen) throw new Error('[console] Command registry is frozen.');
    const canonical = this.resolveName(nameOrAlias);
    const entry = canonical ? this._entries.get(canonical) : null;
    if (!entry) return false;
    for (const alias of entry.meta.aliases) this._aliases.delete(normalizeName(alias));
    this._entries.delete(canonical);
    this.revision++;
    return true;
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

  list({ includeHidden = false, detailed = false } = {}) {
    return [...this._entries.values()]
      .map((entry) => detailed ? entry.meta.toJSON() : entry.meta.toJSON())
      .filter((meta) => includeHidden || !meta.hidden)
      .sort((left, right) => left.name.localeCompare(right.name));
  }

  groups(options = {}) {
    const output = Object.create(null);
    for (const meta of this.list(options)) (output[meta.namespace] ||= []).push(meta);
    return output;
  }

  resolve(nameOrAlias, app = this.app) {
    const entry = this.get(nameOrAlias);
    if (!entry) return null;
    if (entry.kind === 'module') {
      throw new Error(`[console] Command [${entry.meta.name}] is lazy; use resolveAsync().`);
    }
    return this._instantiate(entry, app);
  }

  async resolveAsync(nameOrAlias, app = this.app) {
    const entry = this.get(nameOrAlias);
    if (!entry) return null;
    if (entry.kind !== 'module') return await this._instantiateAsync(entry, app);
    if (entry.loaded) return this._instantiateLoaded(entry.loaded, app, entry.meta);
    if (!entry.loadPromise) {
      entry.loadPromise = import(pathToFileURL(path.resolve(entry.meta.sourceFile || entry.meta.modulePath)).href)
        .then((module) => {
          const target = module[entry.meta.exportName || 'default'] ?? module.default;
          if (!target) throw new Error(`[console] Export [${entry.meta.exportName || 'default'}] not found in [${entry.meta.sourceFile}].`);
          entry.loaded = target;
          return target;
        })
        .finally(() => { entry.loadPromise = null; });
    }
    return this._instantiateLoaded(await entry.loadPromise, app, entry.meta);
  }

  parse(nameOrAlias, inputArgs = [], app = this.app) {
    const command = this.resolve(nameOrAlias, app);
    if (!command) return null;
    if (typeof command.parse === 'function') {
      let parsed = command.parse(inputArgs);
      if (parsed === false) {
        const canonical = this.resolveName(nameOrAlias);
        const values = [...inputArgs];
        if (values.length) values[0] = canonical;
        parsed = command.parse(values);
      }
    }
    return command;
  }

  async discover(directory, options = {}) {
    const root = path.resolve(String(directory || ''));
    let info;
    try { info = await stat(root); } catch { return this; }
    if (!info.isDirectory()) return this;
    if (this._loadedDirectories.has(root) && options.once !== false) return this;
    this._loadedDirectories.add(root);

    const files = [];
    const walk = async (current) => {
      const entries = await readdir(current, { withFileTypes: true });
      entries.sort((a, b) => a.name.localeCompare(b.name));
      for (const item of entries) {
        if (item.name.startsWith('.') || item.name === 'node_modules') continue;
        const absolute = path.join(current, item.name);
        if (item.isDirectory() && options.recursive !== false) await walk(absolute);
        else if (item.isFile() && /\.(?:m?js)$/i.test(item.name)) files.push(absolute);
      }
    };
    await walk(root);

    let processed = 0;
    for (const file of files) {
      options.signal?.throwIfAborted?.();
      try {
        const module = await import(pathToFileURL(file).href);
        for (const [exportName, value] of Object.entries(module)) {
          if (!(isClass(value) || commandObject(value) || value instanceof CommandDescriptor)) continue;
          this.add(value, {
            sourceFile: file,
            exportName,
            registration: 'discovery',
            owner: options.owner || 'application.discovery',
            priority: options.priority ?? 20,
            allowConstructorProbe: options.allowConstructorProbe !== false,
          });
        }
      } catch (error) {
        this._rejections.push({ reason: 'discovery-error', source: file, message: error?.message || String(error) });
        if (options.failOnError === true) throw error;
      }
      if (++processed % Math.max(1, Number(options.maxPerSlice) || 64) === 0) {
        await new Promise((resolve) => setImmediate(resolve));
      }
    }
    return this;
  }

  async syncFromContainer(app = this.app, options = {}) { return await this.refresh(app, options); }

  async refresh(app = this.app, options = {}) {
    this.setApplication(app || this.app);
    if (this.frozen && options.force !== true) return this;
    const tag = options.tag || COMMAND_TAG;

    if (options.includeConfigured !== false) {
      for (const binding of uniqueStrings(options.bindings)) {
        this.addBinding(binding, await bindingDescriptorOptions(this.app, binding, {
          owner: ownerOf(this.app, binding) || 'configuration',
          registration: 'configured-binding', priority: 40,
        }));
      }
    }

    if (options.includeTagged !== false) {
      const keys = taggedKeys(this.app, tag);
      for (const key of keys) this.addBinding(key, await bindingDescriptorOptions(this.app, key, {
        owner: ownerOf(this.app, key) || 'provider', registration: 'tag', priority: 60,
      }));
      if (!keys.length || options.resolveFallback === true) {
        for (const value of taggedValues(this.app, tag)) {
          if (typeof value === 'string') this.addBinding(value, { registration: 'tag-value', priority: 50 });
          else this.add(value, { registration: 'tag-value', priority: 50 });
        }
      }
    }

    if (options.includeProviderCommands !== false) {
      let definitions = [];
      try { definitions = this.app?.providerManager?.getProviders?.() || []; } catch {}
      for (const definition of definitions) {
        const candidates = [definition?.commands, definition?.provider?.commands, definition?.instance?.commands];
        try { if (typeof definition?.instance?.getCommands === 'function') candidates.push(await definition.instance.getCommands()); } catch {}
        for (const values of candidates) {
          for (const value of Array.isArray(values) ? values : values ? [values] : []) {
            this.add(value, {
              owner: definition.id || definition.name || definition.provider?.name || 'provider',
              registration: 'provider', priority: 50,
            });
          }
        }
      }
    }
    return this;
  }

  async finalize(options = {}) {
    await this.refresh(options.app || this.app, options);
    const check = this.check({ validateBindings: options.validateBindings !== false });
    if (!check.ok && options.failOnError === true) {
      const error = new Error(`Console registry validation failed: ${check.unresolved.length} unresolved binding(s).`);
      error.code = 'CONSOLE_REGISTRY_INVALID';
      error.details = check;
      throw error;
    }
    this.finalized = true;
    this.state = options.freeze === true ? 'frozen' : 'finalized';
    if (options.freeze === true) this.frozen = true;
    return this;
  }

  loadManifest(manifest, options = {}) {
    if (this.frozen && options.allowFinalizedRefresh !== true) throw new Error('[console] Command registry is frozen.');
    for (const command of manifest?.commands || []) this.add(command, {
      ...command, registration: 'manifest', priority: command.priority ?? 70,
      allowConstructorProbe: false,
    });
    return this;
  }

  inspect(name) {
    const entry = this.get(name);
    if (!entry) return null;
    return {
      ...entry.meta.toJSON(), kind: entry.kind,
      canonicalName: entry.meta.name,
      invokedAs: normalizeName(name),
      provider: entry.meta.binding ? ownerOf(this.app, entry.meta.binding) : entry.meta.owner,
      resolved: entry.kind !== 'binding' || bindingExists(this.app, entry.meta.binding),
    };
  }

  why(name) {
    const info = this.inspect(name);
    if (!info) return null;
    return {
      command: info.name,
      invokedAs: info.invokedAs,
      registrationSource: info.registrationSource,
      owner: info.owner,
      binding: info.binding,
      sourceFile: info.sourceFile,
      boot: info.boot,
      requires: info.requires,
      processMode: info.processMode,
      transportOwnership: {
        explicit: info.allowTransportStart,
        automatic: info.allowTransportAutoStart,
      },
    };
  }

  check(options = {}) {
    const unresolved = [];
    if (options.validateBindings !== false) {
      for (const entry of this._entries.values()) {
        if (entry.kind === 'binding' && !bindingExists(this.app, entry.meta.binding)) {
          unresolved.push({ command: entry.meta.name, binding: entry.meta.binding });
        }
      }
    }
    return {
      ok: unresolved.length === 0 && (!this.strict || this._conflicts.length === 0),
      state: this.state,
      revision: this.revision,
      commandCount: this.size,
      conflicts: [...this._conflicts],
      rejections: [...this._rejections],
      unresolved,
      taggedBindings: taggedKeys(this.app, options.tag || COMMAND_TAG),
    };
  }

  graph(name = null) {
    const entries = name ? [this.get(name)].filter(Boolean) : [...this._entries.values()];
    return entries.map((entry) => ({
      command: entry.meta.name,
      aliases: [...entry.meta.aliases],
      binding: entry.meta.binding,
      provider: entry.meta.binding ? ownerOf(this.app, entry.meta.binding) : entry.meta.owner,
      requires: [...entry.meta.requires],
      optional: [...entry.meta.optional],
      middleware: entry.meta.middleware.map((value) => typeof value === 'string' ? value : value?.name || '[middleware]'),
      boot: entry.meta.boot,
      processMode: entry.meta.processMode,
      allowTransportStart: entry.meta.allowTransportStart,
    }));
  }

  suggest(name, options = {}) {
    const needle = normalizeName(name);
    const limit = Math.max(1, Number(options.limit) || 5);
    return [...this._entries.keys(), ...this._aliases.keys()]
      .map((candidate) => ({ candidate, distance: distance(needle, candidate) }))
      .sort((a, b) => a.distance - b.distance || a.candidate.localeCompare(b.candidate))
      .slice(0, limit)
      .map((item) => item.candidate);
  }

  _instantiate(entry, app) {
    if (entry.kind === 'binding') {
      const resolved = safeResolve(app, entry.meta.binding, null);
      if (resolved == null) throw new Error(`[console] Could not resolve command binding [${entry.meta.binding}].`);
      return this._instantiateLoaded(resolved, app, entry.meta);
    }
    return this._instantiateLoaded(entry.source, app, entry.meta);
  }

  async _instantiateAsync(entry, app) {
    if (entry.kind === 'binding') {
      const resolved = await safeResolveAsync(app, entry.meta.binding, null);
      if (resolved == null) throw new Error(`[console] Could not resolve command binding [${entry.meta.binding}].`);
      return this._instantiateLoaded(resolved, app, entry.meta);
    }
    return this._instantiateLoaded(entry.source, app, entry.meta);
  }

  _instantiateLoaded(value, app, meta) {
    if (value?.default && !commandObject(value)) value = value.default;
    if (isClass(value)) return new value(app);
    if (typeof value === 'function' && typeof value.prototype?.handle !== 'function') return value;
    if (value && typeof value === 'object') {
      if (!value.app) {
        try { value.app = app; } catch {}
      }
      return value;
    }
    throw new Error(`[console] Invalid command implementation for [${meta.name}].`);
  }

  _set(name, entry, options = {}) {
    const existing = this._entries.get(name);
    if (existing) {
      const policy = normalizePolicy(options.duplicatePolicy || this.duplicatePolicy, 'priority');
      const replace = policy === 'last'
        || (policy === 'priority' && entry.meta.priority > existing.meta.priority);
      const conflict = {
        type: 'command', name, policy,
        existing: existing.meta.toJSON(), incoming: entry.meta.toJSON(), replaced: replace,
      };
      this._conflicts.push(conflict);
      if (policy === 'error') throw new Error(`[console] Duplicate command [${name}].`);
      if (!replace) return false;
      for (const alias of existing.meta.aliases) this._aliases.delete(normalizeName(alias));
    }

    this._entries.set(name, entry);
    for (const aliasValue of entry.meta.aliases) {
      const alias = normalizeName(aliasValue);
      if (!alias || alias === name) continue;
      const current = this._aliases.get(alias) || (this._entries.has(alias) ? alias : null);
      if (current && current !== name) {
        const policy = normalizePolicy(options.aliasConflictPolicy || this.aliasConflictPolicy, 'priority');
        const currentEntry = this._entries.get(current);
        const replace = policy === 'last'
          || (policy === 'priority' && entry.meta.priority > Number(currentEntry?.meta?.priority || 0));
        this._conflicts.push({ type: 'alias', alias, current, incoming: name, policy, replaced: replace });
        if (policy === 'error') throw new Error(`[console] Alias [${alias}] conflicts with [${current}].`);
        if (!replace) continue;
      }
      this._aliases.set(alias, name);
    }
    this.revision++;
    if (this.finalized) this.state = 'mutable';
    this.finalized = false;
    return true;
  }
}

function distance(left, right) {
  const a = String(left); const b = String(right);
  const previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    let diagonal = previous[0]; previous[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const above = previous[j];
      previous[j] = Math.min(previous[j] + 1, previous[j - 1] + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1));
      diagonal = above;
    }
  }
  return previous[b.length];
}

export default CommandRegistry;
