'use strict';
import { freeze } from '../support/index.js';

const BUILT_INS = {
  counter: { type: 'component', actions: ['increment', 'decrement', 'reset'], props: ['title'], state: 'ephemeral' },
  form: { type: 'form', actions: ['submit', 'reset'], state: 'session' },
  wizard: { type: 'wizard', actions: ['next', 'previous', 'submit'], state: 'persistent' },
  dashboard: { type: 'page', actions: ['refresh'], state: 'persistent', broadcast: true },
  'data-grid': { type: 'nested', actions: ['sort', 'filter', 'paginate'], state: 'session' },
  upload: { type: 'upload', actions: ['begin', 'cancel', 'complete'], state: 'session' },
  collaboration: { type: 'collaboration', actions: ['applyOperation'], state: 'clustered', presence: true, broadcast: true },
  workspace: { type: 'page', actions: ['refresh'], state: 'persistent', sdspa: true },
  operations: { type: 'stream', actions: ['refresh'], state: 'ephemeral', broadcast: true },
};

export class LivePresetRegistry {
  constructor(presets = {}) { this.presets = new Map(Object.entries({ ...BUILT_INS, ...presets })); }
  register(name, preset, { replace = false } = {}) {
    if (this.presets.has(name) && !replace) throw new Error(`Live preset [${name}] is already registered.`);
    this.presets.set(name, freeze({ ...preset })); return this;
  }
  get(name) { const value = this.presets.get(name); if (!value) throw new Error(`Unknown Live preset [${name}].`); return value; }
  list() { return [...this.presets.entries()].map(([name, preset]) => ({ name, ...preset })).sort((a, b) => a.name.localeCompare(b.name)); }
}
export default LivePresetRegistry;
