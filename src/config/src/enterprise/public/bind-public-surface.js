'use strict';

import {
  createCallableFacade,
  describePublicSurface,
  CONFIG_PUBLIC_METHODS as PUBLIC_METHODS,
  CONFIG_PUBLIC_PROPERTIES as PUBLIC_PROPERTIES,
} from '../../public/surface.js';

/**
 * Compatibility binder retained for enterprise adapters that construct their
 * callable before the backing service is available. New code should prefer
 * createCallableFacade(service).
 */
export function bindPublicSurface(callable, service, extras = {}) {
  if (typeof callable !== 'function') throw new TypeError('callable facade required');
  if (!service) throw new TypeError('config service required');

  const complete = createCallableFacade(service, { extras });
  for (const name of PUBLIC_METHODS) {
    if (typeof complete[name] !== 'function') continue;
    Object.defineProperty(callable, name, {
      configurable: true,
      enumerable: false,
      writable: false,
      value: complete[name],
    });
  }

  for (const name of PUBLIC_PROPERTIES) {
    if (!(name in complete)) continue;
    Object.defineProperty(callable, name, {
      configurable: true,
      enumerable: false,
      get: () => complete[name],
    });
  }

  Object.defineProperty(callable, '_service', {
    configurable: true,
    enumerable: false,
    writable: false,
    value: service,
  });
  Object.defineProperty(callable, 'publicSurface', {
    configurable: true,
    enumerable: false,
    writable: false,
    value: () => describePublicSurface(callable),
  });
  return callable;
}

export default bindPublicSurface;
