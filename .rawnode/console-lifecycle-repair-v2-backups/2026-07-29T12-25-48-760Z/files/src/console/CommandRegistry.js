'use strict';

// src/console/CommandRegistry.js
// Zero-dependency command registry for RawNode Console.
// Goals: exact command matching, provider-owned commands, discovery, dedupe, aliases,
// JSON-safe metadata, and no accidental prefix collisions.

import path from 'node:path';
import { readdir, stat } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const COMMAND_TAG = 'console.command';

function isClass(fn) {
  if (typeof fn !== 'function') return false;
  const src = Function.prototype.toString.call(fn);
  return /^class\s/.test(src) || (fn.prototype && typeof fn.prototype.handle === 'function');
}

function firstToken(signature) {
  return String(signature || '').trim().split(/\s+/)[0] || '';
}

function normalizeName(name) {
  return String(name || '').trim().toLowerCase();
}

function normalizeAliasList(value) {
  if (value == null || value === false) return [];
  const list = Array.isArray(value) ? value : String(value).split(',');
  return Array.from(new Set(list.map((x) => normalizeName(x)).filter(Boolean)));
}

function safeResolve(app, key, fallback = undefined) {
  try {
    if (app && typeof app.resolve === 'function') {
      const value = app.resolve(key);
      return value === undefined ? fallback : value;
    }
  } catch {}
  return fallback;
}

function safeTagged(app, tag) {
  const out = [];
  const seen = new Set();

  const push = (value) => {
    if (value == null) return;
    const list = Array.isArray(value)
      ? value
      : (typeof value[Symbol.iterator] === 'function' && typeof value !== 'string' ? Array.from(value) : [value]);

    for (const item of list) {
      const key = typeof item === 'string' ? `string:${item}` : item;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(item);
    }
  };

  const call = (target, fn, ...args) => {
    try {
      if (target && typeof target[fn] === 'function') push(target[fn](...args));
    } catch {}
  };

  // App-level facades, if Application exposes them.
  for (const fn of ['tagged', 'resolveTagged', 'getTagged', 'makeTagged']) call(app, fn, tag);

  // Container-level fallback. This is important because most providers bind/tag
  // services on app.container while ConsoleServiceProvider passes the Application
  // instance into CommandRegistry.syncFromContainer().
  const container = app?.container || app?._container || app?.ioc;
  for (const fn of ['tagged', 'resolveTagged', 'getTagged', 'makeTagged']) call(container, fn, tag);

  // Last-resort key lookup for containers that expose keysTagged() but not tagged().
  try {
    const keys = typeof app?.keysTagged === 'function' ? app.keysTagged(tag) : null;
    if (Array.isArray(keys)) keys.forEach((key) => push(safeResolve(app, key, key)));
  } catch {}

  try {
    const keys = typeof container?.keysTagged === 'function' ? container.keysTagged(tag) : null;
    if (Array.isArray(keys)) {
      keys.forEach((key) => {
        try { push(typeof container.resolve === 'function' ? container.resolve(key) : key); }
        catch { push(key); }
      });
    }
  } catch {}

  return out;
}

function safeCommandProbe(CommandLike, app = null) {
  if (!CommandLike) return null;

  if (typeof CommandLike === 'object') {
    if (typeof CommandLike.signature === 'string' && typeof CommandLike.handle === 'function') return CommandLike;
    if (CommandLike.command && (typeof CommandLike.command === 'function' || typeof CommandLike.command === 'object')) {
      return safeCommandProbe(CommandLike.command, app);
    }
    return null;
  }

  if (typeof CommandLike !== 'function') return null;

  // Discovery must never execute arbitrary exported helper functions. Command
  // modules commonly export parsers/formatters beside their command class; the
  // previous probe instantiated every function and could trigger side effects
  // (including corrupting --json output) before a command even ran.
  if (!isClass(CommandLike)) {
    if (typeof CommandLike.signature === 'string' && typeof CommandLike.handle === 'function') return CommandLike;
    return null;
  }

  try {
    const instance = new CommandLike(app);
    if (typeof instance?.signature === 'string' && typeof instance?.handle === 'function') return instance;
  } catch {}

  return null;
}

function metadataFromCommand(command, extra = {}) {
  const signature = String(extra.signature || command?.signature || '').trim();
  const name = normalizeName(extra.name || firstToken(signature));
  if (!name) return null;

  return {
    name,
    signature,
    description: String(extra.description || command?.description || ''),
    namespace: String(extra.namespace || (name.includes(':') ? name.split(':')[0] : 'general')),
    hidden: extra.hidden === true || command?.hidden === true,
    aliases: normalizeAliasList(extra.aliases || command?.aliases),
  };
}

export class CommandRegistry {
  constructor(app = null, options = {}) {
    this.app = app;
    this.strict = options.strict !== false;
    this._entries = new Map(); // canonical name -> entry
    this._aliases = new Map(); // alias -> canonical name
    this._loadedDirectories = new Set();
  }

  get size() {
    return this._entries.size;
  }

  setApplication(app) {
    this.app = app;
    return this;
  }

  add(commandLike, options = {}) {
    if (!commandLike) return this;

    // Provider can pass: { binding: 'command.live.doctor', signature: 'live:doctor' }
    if (typeof commandLike === 'object' && typeof commandLike.binding === 'string') {
      return this.addBinding(commandLike.binding, { ...commandLike, ...options });
    }

    if (typeof commandLike === 'string') {
      return this.addBinding(commandLike, options);
    }

    const probe = safeCommandProbe(commandLike, this.app);
    const meta = metadataFromCommand(probe, options);
    if (!meta) {
      if (this.strict) throw new Error('[console] Command must expose signature and handle().');
      return this;
    }

    this._set(meta.name, {
      kind: isClass(commandLike) ? 'class' : 'instance',
      source: commandLike,
      meta,
    });

    return this;
  }

  addMany(commands = []) {
    for (const command of commands || []) this.add(command);
    return this;
  }

  addBinding(binding, options = {}) {
    const name = normalizeName(options.name || firstToken(options.signature) || binding.replace(/^command\./, '').replace(/\./g, ':'));
    const signature = String(options.signature || name).trim();
    const meta = {
      name,
      signature,
      description: String(options.description || ''),
      namespace: String(options.namespace || (name.includes(':') ? name.split(':')[0] : 'general')),
      hidden: options.hidden === true,
      aliases: normalizeAliasList(options.aliases),
    };

    this._set(name, {
      kind: 'binding',
      source: String(binding),
      meta,
    });

    return this;
  }

  remove(nameOrAlias) {
    const canonical = this.resolveName(nameOrAlias);
    if (!canonical) return false;
    const entry = this._entries.get(canonical);
    if (!entry) return false;
    for (const alias of entry.meta.aliases || []) this._aliases.delete(alias);
    this._entries.delete(canonical);
    return true;
  }

  has(nameOrAlias) {
    return !!this.resolveName(nameOrAlias);
  }

  resolveName(nameOrAlias) {
    const n = normalizeName(nameOrAlias);
    if (!n) return null;
    if (this._entries.has(n)) return n;
    return this._aliases.get(n) || null;
  }

  get(nameOrAlias) {
    const canonical = this.resolveName(nameOrAlias);
    return canonical ? this._entries.get(canonical) || null : null;
  }

  list({ includeHidden = false } = {}) {
    return Array.from(this._entries.values())
      .map((entry) => ({ ...entry.meta }))
      .filter((meta) => includeHidden || !meta.hidden)
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  groups({ includeHidden = false } = {}) {
    const grouped = Object.create(null);
    for (const meta of this.list({ includeHidden })) {
      const ns = meta.namespace || 'general';
      if (!grouped[ns]) grouped[ns] = [];
      grouped[ns].push(meta);
    }
    return grouped;
  }

  resolve(nameOrAlias, app = this.app) {
    const entry = this.get(nameOrAlias);
    if (!entry) return null;

    if (entry.kind === 'binding') {
      const resolved = safeResolve(app, entry.source, null);
      if (!resolved) throw new Error(`[console] Could not resolve command binding [${entry.source}].`);
      if (typeof resolved === 'function' && isClass(resolved)) return new resolved(app);
      if (typeof resolved === 'function' && typeof resolved.prototype?.handle !== 'function') return resolved(app);
      return resolved;
    }

    if (entry.kind === 'class') return new entry.source(app);
    if (entry.kind === 'instance') {
      const instance = entry.source;
      if (instance && typeof instance === 'object' && !instance.app) instance.app = app;
      return instance;
    }

    throw new Error(`[console] Invalid command entry for [${entry.meta.name}].`);
  }

  parse(nameOrAlias, inputArgs = [], app = this.app) {
    const command = this.resolve(nameOrAlias, app);
    if (!command) return null;
    if (typeof command.parse === 'function') {
      const ok = command.parse(inputArgs);
      if (ok === false) {
        // Aliases still parse against the canonical signature token.
        const canonical = this.resolveName(nameOrAlias);
        const canonicalArgs = [...inputArgs];
        if (canonicalArgs.length) canonicalArgs[0] = canonical;
        command.parse(canonicalArgs);
      }
    }
    return command;
  }

  async discover(directory, options = {}) {
    const recursive = options.recursive !== false;
    const root = path.resolve(String(directory || ''));
    if (!root) return this;

    let st;
    try { st = await stat(root); } catch { return this; }
    if (!st.isDirectory()) return this;

    if (this._loadedDirectories.has(root) && options.once !== false) return this;
    this._loadedDirectories.add(root);

    const stack = [root];
    while (stack.length) {
      const dir = stack.pop();
      let entries;
      try { entries = await readdir(dir, { withFileTypes: true }); } catch { continue; }

      for (const ent of entries) {
        const abs = path.join(dir, ent.name);
        if (ent.isDirectory()) {
          if (recursive) stack.push(abs);
          continue;
        }
        if (!ent.isFile() || !/\.(mjs|js)$/i.test(ent.name)) continue;
        if (/(^_|\.test\.|\.spec\.)/i.test(ent.name)) continue;

        let mod;
        try { mod = await import(pathToFileURL(abs).href); } catch { continue; }
        for (const exported of Object.values(mod)) {
          const probe = safeCommandProbe(exported, this.app);
          if (probe) this.add(exported);
        }
      }
    }

    return this;
  }

  async syncFromContainer(app = this.app) {
    if (!app) return this;

    const list = safeResolve(app, 'console.commands', null);
    if (Array.isArray(list)) this.addMany(list);

    const tagged = safeTagged(app, COMMAND_TAG);
    for (const item of tagged) {
      if (typeof item === 'string') this.addBinding(item, { signature: item.replace(/^command\./, '').replace(/\./g, ':') });
      else this.add(item);
    }

    return this;
  }

  _set(name, entry) {
    const canonical = normalizeName(name);
    if (!canonical) throw new Error('[console] Empty command name.');

    const existing = this._entries.get(canonical);
    if (existing && existing.kind === entry.kind && existing.source === entry.source) return;

    this._entries.set(canonical, entry);

    for (const alias of entry.meta.aliases || []) {
      if (!alias || alias === canonical) continue;
      this._aliases.set(alias, canonical);
    }
  }
}

export default CommandRegistry;
