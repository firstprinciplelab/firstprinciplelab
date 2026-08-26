'use strict';

import { InvalidThemeError } from '../foundation/errors.js';
import { DEFAULT_DARK_THEME, DEFAULT_LIGHT_THEME } from './SemanticPalette.js';

const BLOCKED = new Set(['__proto__', 'prototype', 'constructor']);
const META_KEYS = new Set(['name', 'mode', 'roles', 'symbols', 'extends', 'version', 'metadata']);

function isRuntime(value) {
  return !!(value && typeof value === 'object' && value.config && value.metrics && value.hooks);
}

function normalizeDefinition(name, definition = {}, options = {}) {
  if (!definition || typeof definition !== 'object') throw new InvalidThemeError(`Theme '${name}' must be an object.`);
  const sourceRoles = definition.roles && typeof definition.roles === 'object'
    ? definition.roles
    : Object.fromEntries(Object.entries(definition).filter(([key]) => !META_KEYS.has(key)));
  const roles = Object.create(null);
  for (const [role, value] of Object.entries(sourceRoles)) {
    if (BLOCKED.has(role)) continue;
    roles[role] = value;
  }
  const symbols = Object.create(null);
  for (const [role, value] of Object.entries(definition.symbols || options.symbols || {})) {
    if (!BLOCKED.has(role)) symbols[role] = String(value);
  }
  return {
    name,
    mode: options.mode || definition.mode || null,
    version: String(options.version || definition.version || '1.0.0'),
    extends: options.extends || definition.extends || null,
    roles,
    symbols,
    metadata: Object.freeze({ ...(definition.metadata || {}), ...(options.metadata || {}) }),
  };
}

export class ThemeRegistry {
  constructor(runtimeOrOptions = {}, maybeOptions = {}) {
    this.runtime = isRuntime(runtimeOrOptions) ? runtimeOrOptions : runtimeOrOptions.runtime || null;
    const options = isRuntime(runtimeOrOptions) ? (maybeOptions || {}) : (runtimeOrOptions || {});
    this.metrics = options.metrics || this.runtime?.metrics || null;
    this.hooks = options.hooks || this.runtime?.hooks || null;
    this.resolveStyle = options.resolveStyle || ((value) => this.runtime?.styleFromTokens?.(value) || value);
    this._themes = new Map();
    this._active = null;

    this.define('default', DEFAULT_DARK_THEME, { active: options.active === 'default' || !options.active });
    this.define('dark', DEFAULT_DARK_THEME);
    this.define('light', DEFAULT_LIGHT_THEME);
    this.define('accessible', {
      extends: 'default',
      roles: {
        error: ['bold', 'underline', 'red'],
        warning: ['bold', 'underline', 'yellow'],
        success: ['bold', 'underline', 'green'],
        info: ['bold', 'cyan'],
      },
    });

    if (options.active && this._themes.has(String(options.active))) this._active = String(options.active);
  }

  get active() {
    return this._active;
  }

  define(name, definition, options = {}) {
    const key = String(name || '').trim();
    if (!key || BLOCKED.has(key)) throw new InvalidThemeError('Theme name is required and must be safe.');
    const normalized = normalizeDefinition(key, definition, options);

    let inheritedRoles = Object.create(null);
    let inheritedSymbols = Object.create(null);
    if (normalized.extends) {
      const parent = this._themes.get(String(normalized.extends));
      if (!parent) throw new InvalidThemeError(`Parent theme '${normalized.extends}' does not exist.`);
      inheritedRoles = { ...parent.roles };
      inheritedSymbols = { ...parent.symbols };
    }

    const record = Object.freeze({
      name: key,
      mode: normalized.mode,
      version: normalized.version,
      extends: normalized.extends,
      roles: Object.freeze({ ...inheritedRoles, ...normalized.roles }),
      symbols: Object.freeze({ ...inheritedSymbols, ...normalized.symbols }),
      metadata: normalized.metadata,
    });

    this._themes.set(key, record);
    if (!this._active || options.active === true) this._active = key;
    this.metrics?.increment?.('themes_defined_total', 1, { name: key });
    this.hooks?.emitSync?.('themeDefined', { name: key, version: record.version });
    return record;
  }

  extend(name, parent, definition = {}, options = {}) {
    return this.define(name, { ...definition, extends: parent }, { ...options, extends: parent });
  }

  use(name) {
    const key = String(name || '').trim();
    if (!this._themes.has(key)) throw new InvalidThemeError(`Theme '${key}' does not exist.`);
    const previous = this._active;
    this._active = key;
    this.metrics?.increment?.('theme_switch_total', 1, { from: previous || 'none', to: key });
    this.hooks?.emitSync?.('themeChanged', { previous, current: key });
    return this.runtime?.root || this;
  }

  theme(name = this._active) {
    return this._themes.get(String(name)) || null;
  }

  role(name, options = {}) {
    const roleName = String(name || '').trim();
    const theme = this.theme(options.theme || this._active);
    if (!theme) return this.runtime?.root || null;
    const raw = theme.roles[roleName];
    if (raw == null) {
      if (options.strict === true) throw new InvalidThemeError(`Theme '${theme.name}' does not define role '${roleName}'.`);
      return this.runtime?.root || null;
    }
    const resolved = this.resolveStyle(raw);
    if (typeof resolved !== 'function') {
      if (options.strict === true) throw new InvalidThemeError(`Theme role '${roleName}' cannot be resolved to a style.`);
      return this.runtime?.root || null;
    }
    return resolved;
  }

  symbol(name, options = {}) {
    return this.theme(options.theme || this._active)?.symbols?.[String(name)] || options.fallback || '';
  }

  remove(name, options = {}) {
    const key = String(name || '').trim();
    const record = this._themes.get(key);
    if (!record) return false;
    if (['default', 'dark', 'light', 'accessible'].includes(key) && options.force !== true) {
      throw new InvalidThemeError(`Built-in theme '${key}' cannot be removed without force: true.`);
    }

    this._themes.delete(key);
    if (this._active === key) {
      const fallback = String(options.fallback || 'default');
      this._active = this._themes.has(fallback)
        ? fallback
        : (this._themes.keys().next().value || null);
    }
    this.metrics?.increment?.('themes_removed_total', 1, { name: key });
    this.hooks?.emitSync?.('themeRemoved', { name: key, active: this._active });
    return record;
  }

  get(name) { return this.theme(name); }
  has(name) { return this._themes.has(String(name)); }

  list() {
    return Array.from(this._themes.values(), (theme) => Object.freeze({
      name: theme.name,
      mode: theme.mode,
      version: theme.version,
      extends: theme.extends,
      roles: Object.keys(theme.roles),
      active: theme.name === this._active,
      metadata: theme.metadata,
    }));
  }

  validate(name = this._active) {
    const theme = this.theme(name);
    if (!theme) return { ok: false, name: String(name), errors: [`Theme '${name}' does not exist.`], warnings: [] };
    const errors = [];
    const warnings = [];
    for (const [role, value] of Object.entries(theme.roles)) {
      try {
        const resolved = this.resolveStyle(value);
        if (typeof resolved !== 'function') errors.push(`Role '${role}' cannot be resolved to a callable style.`);
      } catch (error) {
        errors.push(`Role '${role}': ${error.message}`);
      }
    }
    for (const expected of ['error', 'warning', 'success', 'info', 'muted', 'accent']) {
      if (!(expected in theme.roles)) warnings.push(`Recommended semantic role '${expected}' is missing.`);
    }
    return {
      ok: errors.length === 0,
      name: theme.name,
      mode: theme.mode,
      roles: Object.keys(theme.roles),
      errors,
      warnings,
    };
  }

  snapshot() {
    return { active: this._active, themes: this.list() };
  }
}

export default ThemeRegistry;
