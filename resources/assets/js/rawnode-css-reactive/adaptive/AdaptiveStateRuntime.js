'use strict';

import * as reactivity from '../../reactive/libs/reactivity.js';

const { signal, effect } = reactivity;

export class AdaptiveStateRuntime {
  constructor(initial = {}) {
    this.state = signal(structuredClone(initial));
    this.version = signal(0);
  }

  get(path = null) {
    const value = this.state();
    return path ? String(path).split('.').reduce((current, part) => current?.[part], value) : value;
  }

  set(patch = {}) {
    const update = () => {
      this.state.set(merge(this.state(), patch));
      this.version.set(this.version() + 1);
    };
    if (typeof reactivity.batch === 'function') reactivity.batch(update);
    else update();
    return this;
  }

  subscribe(listener) { return effect(() => listener(this.state(), this.version())); }
  snapshot() { return Object.freeze({ version: this.version(), state: structuredClone(this.state()) }); }
}

function merge(base, patch) {
  const output = { ...(base || {}) };
  for (const [key, value] of Object.entries(patch || {})) {
    output[key] = value && typeof value === 'object' && !Array.isArray(value)
      ? merge(output[key], value)
      : value;
  }
  return output;
}

export default AdaptiveStateRuntime;
