'use strict';

import AdvancedConfig from '../config/config.js';
import { config, createConfig } from '../core/index.js';
import { SchemaManager } from '../config/schema/index.js';
import ConfigManager from '../config-manager/index.js';

function toCallable(instance) {
  if (instance && typeof instance.asCallable === 'function') return instance.asCallable();
  function callable(namespace = '') {
    if (typeof instance.ns === 'function') return instance.ns(String(namespace || ''));
    if (typeof instance.namespace === 'function') return instance.namespace(String(namespace || ''));
    if (typeof instance === 'function') return instance(String(namespace || ''));
    throw new TypeError('Configuration instance does not expose a namespace accessor.');
  }
  return new Proxy(callable, {
    apply(_target, _thisArg, args) { return callable(args?.[0]); },
    get(_target, property) {
      const value = instance[property];
      return typeof value === 'function' ? value.bind(instance) : value;
    },
    set(_target, property, value) { instance[property] = value; return true; },
    has(_target, property) { return property in instance; },
  });
}

/**
 * Compatibility constructor/factory for the advanced configuration engine.
 * - new Config(options)
 * - Config(options)
 * Both return the historical callable facade.
 */
function Config(options = {}) {
  return toCallable(new AdvancedConfig(options));
}

Object.assign(Config, {
  Config,
  ConfigCore: AdvancedConfig,
  config,
  createConfig,
  SchemaManager,
  ConfigManager,
});

export default Config;
export { Config, AdvancedConfig as ConfigCore, config, createConfig, SchemaManager, ConfigManager };
