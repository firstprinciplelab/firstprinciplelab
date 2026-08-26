'use strict';

import { IslandRuntime } from '../../../resources/assets/js/view/universal/runtime/IslandRuntime.js';
import { ModulePolicy } from '../../../resources/assets/js/view/universal/runtime/ModulePolicy.js';

const G = typeof globalThis !== 'undefined' ? globalThis : window;

export class RawNodeIslands extends IslandRuntime {
  constructor(options = {}) {
    super({
      ...options,
      modulePolicy: options.modulePolicy || new ModulePolicy({
        sameOrigin: options.sameOrigin !== false,
        allowedPrefixes: options.allowedPrefixes || ['#', '/assets/js/', '/__rnv__/views/', './', '../'],
        loader: options.moduleLoader,
      }),
      strictModules: options.strictModules === true,
    });
    this.base = options.base || '';
  }

  async hydrate(element, declaration = {}, context = {}) {
    const name = element?.getAttribute?.('data-rn-island') || element?.getAttribute?.('data-rnr-island');
    const registered = name ? this.registry.get(name) : null;
    const module = declaration.module
      || element?.getAttribute?.('data-rn-module')
      || (!registered && this.base && name ? `${this.base}${name}.js` : null);
    return await super.hydrate(element, { name, ...declaration, module }, context);
  }

  scan(root = globalThis.document, declarations = [], context = {}) {
    super.scan(root, declarations, context);
    return this;
  }
}

export function bootRawNodeIslands(options = {}) {
  const islands = new RawNodeIslands(options);
  G.RawNodeIslands = islands;
  const boot = () => islands.scan(globalThis.document);
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
    else queueMicrotask(boot);
  }
  return islands;
}

export default RawNodeIslands;
