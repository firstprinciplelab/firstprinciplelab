'use strict';

import { performance } from 'node:perf_hooks';
import RawNodeServiceResolver from './RawNodeServiceResolver.js';

const CAPABILITIES = Object.freeze({
  database: ['collection', 'withTransaction', 'startSession'],
  hash: ['verify', 'check', 'compare'],
  session: ['regenerate', 'rotate', 'destroy', 'invalidate'],
  auth: ['user', 'setUser', 'login', 'guard', 'context'],
  access: ['authorize', 'can', 'allows', 'decide', 'check'],
  security: ['audit', 'record', 'emit', 'inspect'],
  events: ['emit', 'dispatch', 'publish'],
  logger: ['info', 'warn', 'error', 'debug'],
});

export default class RuntimeBindingProbe {
  constructor({ required = ['database', 'hash', 'session', 'auth', 'access'] } = {}) {
    this.required = new Set(required);
  }

  async run({ report, services }) {
    const started = performance.now();
    const evidence = {};
    const missing = [];
    const incapable = [];

    for (const [name, binding] of Object.entries(services || {})) {
      const description = RawNodeServiceResolver.describe(binding);
      const capability = RawNodeServiceResolver.capability(
        binding?.service,
        CAPABILITIES[name] || [],
      );

      evidence[name] = { ...description, capability };

      if (this.required.has(name) && !description.available) missing.push(name);
      if (this.required.has(name) && description.available && !capability) incapable.push(name);
    }

    const durationMs = Math.round((performance.now() - started) * 100) / 100;

    if (missing.length || incapable.length) {
      return report.fail(
        'runtime.bindings',
        'RawNode institutional service bindings',
        'Required RawNode services are missing or do not expose a recognized commissioning capability.',
        { missing, incapable, bindings: evidence },
        true,
        durationMs,
      );
    }

    return report.pass(
      'runtime.bindings',
      'RawNode institutional service bindings',
      'Required RawNode services resolved through the institutional context.',
      { bindings: evidence },
      true,
      durationMs,
    );
  }
}
