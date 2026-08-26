'use strict';

import { createColors } from './createColors.js';
import { createColorsFrameworkCommands } from '../console/frameworkCommands.js';

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function resolver(app) {
  if (typeof app?.resolve === 'function') return app.resolve.bind(app);
  if (typeof app?.container?.resolve === 'function') return app.container.resolve.bind(app.container);
  return () => undefined;
}

function safeResolve(app, key, fallback = null) {
  try {
    const value = resolver(app)(key);
    return value === undefined ? fallback : value;
  } catch {
    return fallback;
  }
}

function bindSingleton(app, key, factory) {
  if (typeof app?.singleton === 'function') {
    app.singleton(key, factory);
    return;
  }
  if (typeof app?.container?.singleton === 'function') {
    app.container.singleton(key, factory);
    return;
  }
  throw new TypeError('ColorsServiceProvider requires an application container with singleton().');
}

function tagCommand(app, binding) {
  for (const target of [app, app?.container]) {
    try {
      if (typeof target?.tag === 'function') {
        target.tag(binding, 'console.command');
        return true;
      }
    } catch {}
  }
  return false;
}

function configGet(config, key, fallback = undefined) {
  if (!config) return fallback;
  if (typeof config.get === 'function') {
    try {
      const value = config.get(key);
      return value === undefined ? fallback : value;
    } catch {
      return fallback;
    }
  }

  let cursor = config;
  for (const part of String(key).split('.')) {
    if (!cursor || typeof cursor !== 'object' || !Object.prototype.hasOwnProperty.call(cursor, part)) return fallback;
    cursor = cursor[part];
  }
  return cursor === undefined ? fallback : cursor;
}

function merge(target, source) {
  if (!isPlainObject(source)) return target;
  for (const [key, value] of Object.entries(source)) {
    if (key === '__proto__' || key === 'prototype' || key === 'constructor') continue;
    if (isPlainObject(value) && isPlainObject(target[key])) target[key] = merge({ ...target[key] }, value);
    else target[key] = value;
  }
  return target;
}

const COMMAND_BINDINGS = Object.freeze([
  ['command.colors.doctor', 'colors:doctor'],
  ['command.colors.capabilities', 'colors:capabilities'],
  ['command.colors.demo', 'colors:demo'],
  ['command.colors.inspect', 'colors:inspect'],
  ['command.colors.theme.validate', 'colors:theme:validate'],
  ['command.colors.benchmark', 'colors:benchmark'],
]);

/**
 * RawNode framework integration without importing framework internals.
 *
 * Bindings:
 * - colors
 * - colors.runtime
 * - colors.metrics
 * - colors.security
 * - colors.themes
 * - colors.plugins
 * - colors.terminal
 * - colors.commands
 * - command.colors.*
 */
export class ColorsServiceProvider {
  static dependencies = ['app'];
  static priority = 4;

  constructor(app, options = {}) {
    this.app = app;
    this.options = isPlainObject(options) ? options : {};
    this._colors = null;
    this._commands = null;
    this._registeredCommands = new Set();
    this._helpers = [];
    this._hookDisposers = [];
  }

  register() {
    const app = this.app;
    const resolve = resolver(app);

    bindSingleton(app, 'colors', () => {
      if (!this._colors) this._colors = createColors(this._configuration());
      return this._colors;
    });
    bindSingleton(app, 'colors.runtime', () => resolve('colors').runtime);
    bindSingleton(app, 'colors.metrics', () => resolve('colors').runtime.metrics);
    bindSingleton(app, 'colors.security', () => resolve('colors').runtime.security);
    bindSingleton(app, 'colors.themes', () => resolve('colors').runtime.themes);
    bindSingleton(app, 'colors.plugins', () => resolve('colors').runtime.plugins);
    bindSingleton(app, 'colors.terminal', () => resolve('colors').terminal());
    bindSingleton(app, 'colors.commands', () => {
      if (!this._commands) {
        this._commands = createColorsFrameworkCommands(resolve('colors'), {
          root: this._basePath(),
        });
      }
      return this._commands;
    });

    for (const [binding, commandName] of COMMAND_BINDINGS) {
      bindSingleton(app, binding, () => {
        const command = resolve('colors.commands').find((entry) => entry.signature.startsWith(commandName));
        if (!command) throw new Error(`RawNode Colors command '${commandName}' is unavailable.`);
        return command;
      });
      tagCommand(app, binding);
    }

    this._installHelper('colors', () => resolve('colors'));
    this._installHelper('color', () => resolve('colors'));
    this._installHelper('terminal', (...args) => resolve('colors').terminal(...args));

    return this;
  }

  async boot() {
    const colors = safeResolve(this.app, 'colors');
    const commands = safeResolve(this.app, 'colors.commands', []);
    this._registerCommands(commands);

    const events = safeResolve(this.app, 'events');
    if (events && typeof events.dispatch === 'function') {
      const off = colors?.hooks?.on?.('pluginFailed', (error, plugin) => {
        try { events.dispatch('colors:plugin:failed', { error, plugin }); } catch {}
      }, { owner: 'ColorsServiceProvider' });
      if (off) this._hookDisposers.push(off);

      const payload = {
        profile: colors?.profile,
        capabilities: colors?.capabilities?.(),
        themes: colors?.themesList?.(),
      };
      for (const eventName of ['internal:colors:ready', 'colors:ready']) {
        try { await events.dispatch(eventName, payload); } catch (error) {
          colors?.runtime?.metrics?.recordError?.(error, 'provider.boot.event');
        }
      }
    }

    return this;
  }

  async teardown() {
    for (const off of this._hookDisposers.splice(0).reverse()) {
      try { off(); } catch {}
    }
    for (const restore of this._helpers.splice(0).reverse()) {
      try { restore(); } catch {}
    }

    const colors = this._colors || safeResolve(this.app, 'colors');
    this._colors = null;
    this._commands = null;
    this._registeredCommands.clear();
    if (colors && typeof colors.dispose === 'function') await colors.dispose();
  }

  async close() {
    await this.teardown();
  }

  _configuration() {
    const config = safeResolve(this.app, 'config');
    const configured = configGet(config, 'colors', {});
    const options = merge({}, isPlainObject(configured) ? configured : {});
    merge(options, this.options);
    if (!options.stream) options.stream = process.stdout;
    return options;
  }

  _basePath() {
    try {
      if (typeof this.app?.basePath === 'function') return this.app.basePath();
      if (typeof this.app?.basePath === 'string') return this.app.basePath;
      if (typeof this.app?.path === 'function') return this.app.path();
    } catch {}
    return process.cwd();
  }

  _installHelper(name, value) {
    if (!this.app || Object.prototype.hasOwnProperty.call(this.app, name)) return;
    Object.defineProperty(this.app, name, {
      configurable: true,
      enumerable: false,
      writable: false,
      value,
    });
    this._helpers.push(() => {
      try { delete this.app[name]; } catch {}
    });
  }

  _registerCommands(commands) {
    const registry = safeResolve(this.app, 'console.registry')
      || safeResolve(this.app, 'commands')
      || safeResolve(this.app, 'console');
    if (!registry) return;

    for (const command of commands || []) {
      const name = String(command.signature || '').trim().split(/\s+/)[0];
      if (!name || this._registeredCommands.has(name)) continue;
      try {
        if (typeof registry.add === 'function') registry.add(command);
        else if (typeof registry.register === 'function') registry.register(command);
        else continue;
        this._registeredCommands.add(name);
      } catch {
        // Tagged command bindings and colors.commands remain available even
        // when a host registry rejects eager registration.
      }
    }
  }
}

export default ColorsServiceProvider;
