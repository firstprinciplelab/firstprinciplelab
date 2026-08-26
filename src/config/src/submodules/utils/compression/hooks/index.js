'use strict';

const EMPTY = Object.freeze({});
const HOOK_NAMES = [
  'beforeCompress',
  'afterCompress',
  'beforeDecompress',
  'afterDecompress',
  'onSkip',
  'onError'
];

const registry = {
  beforeCompress: [],
  afterCompress: [],
  beforeDecompress: [],
  afterDecompress: [],
  onSkip: [],
  onError: []
};

function registerHooks(hooksObj) {
  if (hooksObj && typeof hooksObj === 'object') {
    for (let i = 0; i < HOOK_NAMES.length; i += 1) {
      const name = HOOK_NAMES[i];
      const fn = hooksObj[name];
      if (typeof fn === 'function') {
        registry[name].push(fn);
      }
    }
  }
}

function emit(name, ctxOrErr, maybeCtx) {
  const fns = registry[name];
  if (fns.length === 0) return;
  // onError(err, ctx)
  if (name === 'onError') {
    const err = ctxOrErr;
    const ctx = maybeCtx || EMPTY;
    for (let i = 0; i < fns.length; i += 1) {
      try { fns[i](err, ctx); } catch (_e) { /* swallow */ }
    }
    return;
  }
  // normal hook: (ctx)
  const ctx = ctxOrErr || EMPTY;
  for (let i = 0; i < fns.length; i += 1) {
    try { fns[i](ctx); } catch (_e) { /* swallow */ }
  }
}

function use(plugin, opts) {
  if (typeof plugin === 'function') {
    const res = plugin(opts || EMPTY);
    if (res && typeof res === 'object') registerHooks(res);
  } else if (plugin && typeof plugin === 'object') {
    if (typeof plugin.install === 'function') {
      const r = plugin.install(opts || EMPTY);
      if (r && typeof r === 'object') registerHooks(r);
    } else {
      registerHooks(plugin);
    }
  }
}

function reset() {
  for (let i = 0; i < HOOK_NAMES.length; i += 1) {
    registry[HOOK_NAMES[i]].length = 0;
  }
}

export default {
  registerHooks,
  emit,
  use,
  reset
};


