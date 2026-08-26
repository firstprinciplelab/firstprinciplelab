'use strict';

// src/submodules/config/hooks/index.js

const HOOK_NAMES = [
  'beforeRead', 'afterRead',
  'beforeParse', 'afterParse',
  'beforeMerge', 'afterMerge',
  'beforeValidate', 'afterValidate',
  'beforeApply', 'afterApply',
  'onChange', 'onSourceError'
];

class Hooks {
  constructor() {
    this._map = Object.create(null);
    for (const n of HOOK_NAMES) { this._map[n] = []; }
  }
  add(name, fn) {
    const list = this._map[name];
    if (list === undefined) { return this; }
    list.push(fn);
    return this;
  }
  async run(name, ctx) {
    const list = this._map[name];
    if (list === undefined || list.length === 0) { return; }
    for (let i = 0; i < list.length; i += 1) {
      const res = list[i](ctx);
      if (res && typeof res.then === 'function') {
        await res;
      }
    }
  }
  has(name) {
    const list = this._map[name];
    return Array.isArray(list) && list.length > 0;
  }
}

export default { Hooks, HOOK_NAMES };
export  { Hooks, HOOK_NAMES };


