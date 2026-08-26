'use strict';

import {
  markMiddlewareFactory,
  middlewareName,
  normalizeAlias,
  normalizeMiddleware,
  parseMiddlewareReference,
  sanitizeRecord,
} from './support.js';
import {
  MiddlewareGroupError,
  MiddlewareRegistrationError,
} from './errors.js';

const DEFAULT_OWNER_PRIORITY = Object.freeze({
  application: 1_000,
  auth: 900,
  access: 850,
  session: 800,
  security: 750,
  http: 700,
  foundation: 600,
  legacy: 100,
  unknown: 0,
});

export class MiddlewareRegistry {
  constructor(options = {}) {
    this.profile = String(options.profile || 'compat').toLowerCase();
    this.duplicatePolicy = options.duplicatePolicy || (this.profile === 'strict' ? 'error' : 'priority');
    this.unknownGroupEntryPolicy = options.unknownGroupEntryPolicy || (this.profile === 'strict' ? 'error' : 'skip-optional');
    this.maxGroupDepth = Math.max(1, Number(options.maxGroupDepth) || 32);
    this.ownerPriority = Object.freeze({ ...DEFAULT_OWNER_PRIORITY, ...(options.ownerPriority || {}) });
    this.aliases = new Map();
    this.groups = new Map();
    this.conflicts = [];
    this.history = [];
    this.frozen = false;
    this.generation = 0;
    this._compiledGroups = new Map();
  }

  register(name, target, options = {}) {
    this._assertMutable();
    const alias = normalizeAlias(name);
    if (!alias) throw new MiddlewareRegistrationError('Middleware alias is required.', { code: 'MIDDLEWARE_ALIAS_REQUIRED' });
    if (!target) throw new MiddlewareRegistrationError(`Middleware alias [${alias}] requires a target.`, { code: 'MIDDLEWARE_TARGET_REQUIRED' });

    const owner = String(options.owner || inferOwner(alias) || 'unknown');
    const priority = Number.isFinite(Number(options.priority))
      ? Number(options.priority)
      : (this.ownerPriority[owner] ?? this.ownerPriority.unknown);
    const current = this.aliases.get(alias);
    const definition = Object.freeze({
      kind: 'alias',
      name: alias,
      target,
      owner,
      priority,
      parameters: Object.freeze([...(options.parameters || [])]),
      protocols: Object.freeze([...(options.protocols || ['http'])]),
      description: options.description || null,
      requiredBindings: Object.freeze([...(options.requiredBindings || [])]),
      tags: Object.freeze([...(options.tags || [])]),
      optional: options.optional === true,
      registeredAt: Date.now(),
    });

    if (current) {
      if (sameTarget(current.target, target) && current.owner === owner) return current;
      const conflict = Object.freeze({
        type: 'alias',
        name: alias,
        existing: summarizeDefinition(current),
        incoming: summarizeDefinition(definition),
        at: Date.now(),
      });
      this.conflicts.push(conflict);
      const decision = this._duplicateDecision(current, definition);
      if (decision === 'keep') return current;
      if (decision === 'error') {
        throw new MiddlewareRegistrationError(
          `Middleware alias [${alias}] is already owned by [${current.owner}].`,
          { code: 'MIDDLEWARE_ALIAS_CONFLICT', details: conflict },
        );
      }
    }

    this.aliases.set(alias, definition);
    this._touch({ action: current ? 'replace' : 'register', kind: 'alias', name: alias, owner });
    return definition;
  }

  registerFactory(name, factory, options = {}) {
    return this.register(name, markMiddlewareFactory(factory), { ...options, parameters: options.parameters || ['...parameters'] });
  }

  registerMany(entries, defaults = {}) {
    const registered = [];
    for (const [name, value] of Object.entries(entries || {})) {
      const spec = value && typeof value === 'object' && !Array.isArray(value) && 'target' in value
        ? value
        : { target: value };
      registered.push(this.register(name, spec.target, { ...defaults, ...spec }));
    }
    return registered;
  }

  importRouterMap(map, options = {}) {
    const owner = options.owner || 'legacy';
    const registered = [];
    for (const [name, target] of Object.entries(map || {})) {
      if (!target) continue;
      registered.push(this.register(name, target, {
        owner: options.ownerResolver?.(name, target) || inferOwner(name) || owner,
        priority: options.priority,
        description: options.description || 'Imported from the existing RawNode router middleware map.',
        optional: options.optional === true,
      }));
    }
    return registered;
  }

  group(name, entries = [], options = {}) {
    this._assertMutable();
    const groupName = normalizeAlias(name);
    if (!groupName) throw new MiddlewareGroupError('Middleware group name is required.', { code: 'MIDDLEWARE_GROUP_NAME_REQUIRED' });
    const normalized = normalizeGroupEntries(entries);
    const owner = String(options.owner || 'foundation');
    const current = this.groups.get(groupName);
    const definition = Object.freeze({
      kind: 'group',
      name: groupName,
      entries: Object.freeze(normalized),
      owner,
      priority: Number(options.priority || this.ownerPriority[owner] || 0),
      description: options.description || null,
      required: options.required === true,
      registeredAt: Date.now(),
    });
    if (current && this.duplicatePolicy === 'error') {
      throw new MiddlewareGroupError(`Middleware group [${groupName}] is already registered.`, {
        code: 'MIDDLEWARE_GROUP_CONFLICT',
        details: { existing: summarizeDefinition(current), incoming: summarizeDefinition(definition) },
      });
    }
    this.groups.set(groupName, definition);
    this._compiledGroups.delete(groupName);
    this._touch({ action: current ? 'replace' : 'register', kind: 'group', name: groupName, owner });
    return definition;
  }

  contribute(groupName, entries, options = {}) {
    this._assertMutable();
    const name = normalizeAlias(groupName);
    const current = this.groups.get(name);
    if (!current) return this.group(name, entries, options);
    const mode = options.prepend === true ? 'prepend' : 'append';
    const next = mode === 'prepend'
      ? [...normalizeGroupEntries(entries), ...current.entries]
      : [...current.entries, ...normalizeGroupEntries(entries)];
    return this.group(name, dedupeGroupEntries(next), { ...current, ...options, owner: options.owner || current.owner });
  }

  has(name) {
    const alias = normalizeAlias(name);
    return this.aliases.has(alias) || this.groups.has(alias);
  }

  get(name) {
    const alias = normalizeAlias(name);
    return this.aliases.get(alias) || this.groups.get(alias) || null;
  }

  resolve(reference, options = {}) {
    if (typeof reference !== 'string') return reference;
    const parsed = parseMiddlewareReference(reference);
    const exact = this.aliases.get(parsed.exact);
    if (exact) return exact.target;
    if (this.groups.has(parsed.exact)) return this.compileGroup(parsed.exact, options);
    const definition = this.aliases.get(parsed.name);
    if (!definition) return null;
    let target = definition.target;
    if (parsed.parameters.length) {
      if (typeof target?.withParameters === 'function') target = target.withParameters(...parsed.parameters);
      else if (typeof target?.factory === 'function') target = target.factory(...parsed.parameters);
      else if (typeof target === 'function' && target.middlewareFactory === true) target = target(...parsed.parameters);
      else throw new MiddlewareRegistrationError(`Middleware [${parsed.name}] does not accept parameters.`, {
        code: 'MIDDLEWARE_PARAMETERS_UNSUPPORTED',
        details: { reference, parameters: parsed.parameters },
      });
    }
    return target;
  }

  compileGroup(name, options = {}) {
    const groupName = normalizeAlias(name);
    if (this._compiledGroups.has(groupName)) return this._compiledGroups.get(groupName);
    const group = this.groups.get(groupName);
    if (!group) throw new MiddlewareGroupError(`Unknown middleware group [${groupName}].`, { code: 'MIDDLEWARE_GROUP_UNKNOWN' });
    const stack = this.expandGroup(groupName, options);
    const compiled = composeMiddleware(stack, { name: groupName });
    Object.defineProperty(compiled, 'middlewareGroup', { value: groupName, enumerable: false });
    this._compiledGroups.set(groupName, compiled);
    return compiled;
  }

  expandGroup(name, options = {}) {
    const output = [];
    const visit = (groupName, depth, visiting) => {
      if (depth > this.maxGroupDepth) {
        throw new MiddlewareGroupError(`Middleware group depth exceeded while expanding [${name}].`, {
          code: 'MIDDLEWARE_GROUP_DEPTH_EXCEEDED', details: { name, maxDepth: this.maxGroupDepth },
        });
      }
      if (visiting.has(groupName)) {
        throw new MiddlewareGroupError(`Middleware group cycle detected at [${groupName}].`, {
          code: 'MIDDLEWARE_GROUP_CYCLE', details: { group: groupName, stack: [...visiting, groupName] },
        });
      }
      const group = this.groups.get(groupName);
      if (!group) throw new MiddlewareGroupError(`Unknown middleware group [${groupName}].`, { code: 'MIDDLEWARE_GROUP_UNKNOWN' });
      const nextVisiting = new Set(visiting).add(groupName);
      for (const entry of group.entries) {
        if (entry.group) {
          if (!this.groups.has(entry.name)) {
            if (entry.optional) continue;
            throw new MiddlewareGroupError(`Group [${groupName}] references unknown group [${entry.name}].`, {
              code: 'MIDDLEWARE_GROUP_ENTRY_UNKNOWN', details: { group: groupName, entry: entry.name },
            });
          }
          visit(entry.name, depth + 1, nextVisiting);
          continue;
        }
        const target = this.resolve(entry.reference, options);
        if (!target) {
          if (entry.optional) continue;
          throw new MiddlewareGroupError(`Group [${groupName}] references unknown middleware [${entry.reference}].`, {
            code: 'MIDDLEWARE_GROUP_ENTRY_UNKNOWN', details: { group: groupName, entry: entry.reference },
          });
        }
        output.push(Object.freeze({ ...entry, target, owner: this.aliases.get(parseMiddlewareReference(entry.reference).name)?.owner || null }));
      }
    };
    visit(normalizeAlias(name), 0, new Set());
    return output;
  }

  routerMap() {
    const map = Object.create(null);
    for (const definition of this.aliases.values()) map[definition.name] = definition.target;
    for (const group of this.groups.values()) map[group.name] = this.compileGroup(group.name);
    return map;
  }

  applyToRouter(router, options = {}) {
    if (!router) return false;
    const existing = router.middlewareMap || Object.create(null);
    const foundation = this.routerMap();
    const map = options.overrideExisting === true
      ? { ...existing, ...foundation }
      : { ...foundation, ...existing };
    if (typeof router.setMiddlewareMap === 'function') router.setMiddlewareMap(map);
    else router.middlewareMap = map;
    return true;
  }

  applyToKernel(kernel, options = {}) {
    if (!kernel) return false;
    const foundation = this.routerMap();
    const existing = kernel.routeMiddleware || Object.create(null);
    kernel.routeMiddleware = options.overrideExisting === true
      ? { ...existing, ...foundation }
      : { ...foundation, ...existing };
    if (kernel.router) this.applyToRouter(kernel.router, options);
    return true;
  }

  freeze() {
    this.frozen = true;
    return this;
  }

  list(options = {}) {
    const aliases = [...this.aliases.values()]
      .filter((entry) => !options.owner || entry.owner === options.owner)
      .map((entry) => ({
        kind: 'alias',
        name: entry.name,
        owner: entry.owner,
        priority: entry.priority,
        target: middlewareName(entry.target),
        parameters: [...entry.parameters],
        protocols: [...entry.protocols],
        requiredBindings: [...entry.requiredBindings],
        tags: [...entry.tags],
        description: entry.description,
      }));
    const groups = [...this.groups.values()].map((entry) => ({
      kind: 'group',
      name: entry.name,
      owner: entry.owner,
      priority: entry.priority,
      entries: entry.entries.map((item) => item.reference || `@${item.name}`),
      description: entry.description,
    }));
    return [...aliases, ...groups].sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));
  }

  doctor(options = {}) {
    const diagnostics = [];
    for (const conflict of this.conflicts) diagnostics.push({ level: 'warning', code: 'MIDDLEWARE_ALIAS_CONFLICT', ...conflict });
    for (const group of this.groups.values()) {
      try {
        const expanded = this.expandGroup(group.name);
        diagnostics.push({ level: 'info', code: 'MIDDLEWARE_GROUP_COMPILED', group: group.name, entries: expanded.map((entry) => entry.reference) });
      } catch (error) {
        diagnostics.push({ level: 'error', code: error.code || 'MIDDLEWARE_GROUP_INVALID', group: group.name, message: error.message, details: sanitizeRecord(error.details) });
      }
    }
    const bindings = options.hasBinding;
    if (typeof bindings === 'function') {
      for (const alias of this.aliases.values()) {
        for (const key of alias.requiredBindings) {
          if (!bindings(key)) diagnostics.push({ level: alias.optional ? 'warning' : 'error', code: 'MIDDLEWARE_BINDING_MISSING', alias: alias.name, binding: key, owner: alias.owner });
        }
      }
    }
    return Object.freeze({
      ok: !diagnostics.some((entry) => entry.level === 'error'),
      profile: this.profile,
      frozen: this.frozen,
      generation: this.generation,
      aliases: this.aliases.size,
      groups: this.groups.size,
      conflicts: this.conflicts.length,
      diagnostics: Object.freeze(diagnostics),
    });
  }

  snapshot() {
    return Object.freeze({
      profile: this.profile,
      frozen: this.frozen,
      generation: this.generation,
      aliases: Object.freeze(this.list().filter((entry) => entry.kind === 'alias')),
      groups: Object.freeze(this.list().filter((entry) => entry.kind === 'group')),
      conflicts: Object.freeze(this.conflicts.map((entry) => sanitizeRecord(entry))),
    });
  }

  _duplicateDecision(current, incoming) {
    if (this.duplicatePolicy === 'replace') return 'replace';
    if (this.duplicatePolicy === 'preserve') return 'keep';
    if (this.duplicatePolicy === 'error') return 'error';
    if (incoming.priority > current.priority) return 'replace';
    if (incoming.priority < current.priority) return 'keep';
    return current.owner === incoming.owner ? 'replace' : 'keep';
  }

  _assertMutable() {
    if (this.frozen) throw new MiddlewareRegistrationError('Middleware registry is frozen.', { code: 'MIDDLEWARE_REGISTRY_FROZEN' });
  }

  _touch(event) {
    this.generation += 1;
    this._compiledGroups.clear();
    this.history.push(Object.freeze({ ...event, generation: this.generation, at: Date.now() }));
    if (this.history.length > 512) this.history.splice(0, this.history.length - 512);
  }
}

export function composeMiddleware(entries, options = {}) {
  const stack = entries.map((entry) => ({
    reference: entry.reference || middlewareName(entry.target || entry),
    handler: normalizeMiddleware(entry.target || entry),
  })).filter((entry) => typeof entry.handler === 'function');

  const composed = function rawnodeMiddlewareGroup(request, response, next) {
    const dispatch = (index, error = null) => {
      if (error) return next(error);
      if (index >= stack.length) return next();
      const entry = stack[index];
      let called = false;
      const downstream = (downstreamError) => {
        if (called) {
          const error = new MiddlewareGroupError(`Middleware [${entry.reference}] called next() more than once.`, {
            code: 'MIDDLEWARE_NEXT_CALLED_TWICE', details: { group: options.name || null, middleware: entry.reference },
          });
          return next(error);
        }
        called = true;
        return dispatch(index + 1, downstreamError || null);
      };
      try {
        return entry.handler(request, response, downstream);
      } catch (cause) {
        return next(cause);
      }
    };
    return dispatch(0);
  };
  Object.defineProperty(composed, 'displayName', { value: `MiddlewareGroup(${options.name || 'anonymous'})`, enumerable: false });
  return composed;
}

function normalizeGroupEntries(entries) {
  const list = Array.isArray(entries) ? entries : [entries];
  const output = [];
  for (const value of list.flat(Infinity)) {
    if (!value) continue;
    if (typeof value === 'string') {
      const optional = value.endsWith('?');
      const source = optional ? value.slice(0, -1) : value;
      const group = source.startsWith('@');
      const name = group ? normalizeAlias(source.slice(1)) : normalizeAlias(parseMiddlewareReference(source).name);
      output.push(Object.freeze({ reference: group ? null : source, name, group, optional }));
      continue;
    }
    if (typeof value === 'object') {
      const reference = value.reference || value.alias || value.middleware || null;
      const group = value.group === true || String(reference || '').startsWith('@');
      const source = group ? String(reference || value.name || '').replace(/^@/, '') : String(reference || value.name || '');
      output.push(Object.freeze({ reference: group ? null : source, name: normalizeAlias(source), group, optional: value.optional === true }));
    }
  }
  return output;
}

function dedupeGroupEntries(entries) {
  const seen = new Set();
  return entries.filter((entry) => {
    const key = `${entry.group ? '@' : ''}${entry.reference || entry.name}:${entry.optional ? 1 : 0}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function inferOwner(name) {
  const alias = String(name || '');
  if (/^(auth|guest|mfa|verified|assurance|password\.|account\.|token\.|risk|abilities|ability\.|can$)/.test(alias)) return 'auth';
  if (/^(role|permission|canAny|canAll|access\.)/.test(alias)) return 'access';
  if (/^(session|csrf)/.test(alias)) return 'session';
  if (/^(security|https|signed|recent-auth|mfa-required)/.test(alias)) return 'security';
  if (/^(requestId|trustedProxy|cors|throttle|rateLimit|body|jsonBody|urlencoded)/.test(alias)) return 'http';
  return 'legacy';
}

function sameTarget(left, right) {
  return left === right || (typeof left === 'function' && typeof right === 'function' && left.name && left.name === right.name && left.toString() === right.toString());
}

function summarizeDefinition(definition) {
  return {
    name: definition.name,
    owner: definition.owner,
    priority: definition.priority,
    target: middlewareName(definition.target),
  };
}

export default MiddlewareRegistry;
