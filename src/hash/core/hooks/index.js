'use strict';

import { getCoreHashRuntime } from '../../runtime/registry.js';
import metrics from '../metrics/index.js';
import { hashError } from '../../errors/HashError.js';

const HISTORICAL_HOOKS = new Set(['beforeHash', 'afterHash', 'beforeVerify', 'afterVerify', 'onRehash', 'onError']);
const runtime = () => getCoreHashRuntime();

export function register(handlers, options = {}) {
  if (handlers == null) return api;
  for (const [name, handler] of Object.entries(handlers)) {
    if (!HISTORICAL_HOOKS.has(name)) throw hashError('PolicyViolationError', `Unknown hook: ${name}`);
    if (typeof handler !== 'function') throw hashError('PolicyViolationError', `Hook '${name}' must be a function`);
  }
  runtime().hookBus.register(handlers, { mode: 'sync', ...options });
  return api;
}

export function fire(name, payload) {
  runtime().hookBus.dispatchSync(name, payload, runtime().context());
}

export function use(plugin, options = {}) {
  if (typeof plugin !== 'function') throw hashError('PolicyViolationError', 'plugin must be a function');
  try {
    const handlers = plugin({ hooks: register, metrics });
    if (handlers) register(handlers, { priority: options.order ?? options.priority });
  } catch (error) {
    fire('onError', { code: error?.code || 'PluginError', message: error?.message || String(error) });
  }
  return api;
}

const api = { register, fire, use };
export default api;
