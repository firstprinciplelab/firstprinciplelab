'use strict';

import { digest, deepFreeze } from '../support/safe.js';

/**
 * Builds the server-reviewed browser helper contract. It contains metadata only;
 * browser implementations come from `/assets/js/helpers/index.js`.
 */
export class UniversalHelperBridge {
  constructor(runtime, options = {}) {
    if (!runtime) throw new TypeError('UniversalHelperBridge requires a HelperRuntime.');
    this.runtime = runtime;
    this.module = options.module || '#rawnode-helpers';
    this.version = options.version || '1.0.0';
  }

  manifest(options = {}) {
    const definitions = this.runtime.exposed('browser', options)
      .map((definition) => ({
        name: definition.name,
        aliases: this.runtime.aliasesFor(definition.name),
        kind: definition.kind,
        async: definition.async,
        sideEffects: [...definition.sideEffects],
        description: definition.description,
      }));
    const stable = {
      schemaVersion: 1,
      module: this.module,
      version: this.version,
      helperBuildId: this.runtime.manifest?.buildId || this.runtime.manifestManager.build().buildId,
      definitions,
    };
    return deepFreeze({ ...stable, buildId: digest(stable) });
  }

  descriptor(options = {}) {
    const manifest = this.manifest(options);
    return deepFreeze({
      id: options.id || 'rawnode-helper-fabric',
      module: this.module,
      required: options.required !== false,
      integrity: options.integrity || null,
      helperManifest: manifest,
      capabilities: ['helpers', 'pure-helpers'],
    });
  }
}

export default UniversalHelperBridge;
