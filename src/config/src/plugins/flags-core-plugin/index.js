'use strict';

// Core accepts plain bundles: { name?, transforms?, hooks?, loaders?, sinks? }
export default {
  name: 'flags-core-plugin',

  // 1) value-level transforms run after interpolation, before (optional) schema
  transforms: [
    function coerceFeatureFlags(value, { path }) {
      if (typeof path === 'string' && path.indexOf('feature.flags.') === 0) {
        if (value === 'true') return true;
        if (value === 'false') return false;
      }
      return value;
    }
  ],

  // 2) lifecycle hooks you already support on the core service
  hooks: [{
    // See: ConfigService._runHook('afterCompile', ...)
    afterCompile({ snapshot }) {
      const flags = (snapshot && snapshot.feature && snapshot.feature.flags) || {};
      const enabled = Object.keys(flags).filter(k => flags[k] === true);
      process.stdout.write(`[flags-core-plugin] enabled: ${enabled.join(', ') || '(none)'}\n`);
    }
  }]
}

