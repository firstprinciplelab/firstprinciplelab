'use strict';

// resources/assets/js/app/components/reactive/index.js

import {
  bootReactiveComponents,
  reactiveComponents,
} from '/assets/js/reactive/component/client/index.js';

import Counter from './Counter.js';

/**
 * The page module is normally emitted near the end of <body>, but this guard
 * also makes the entry safe when it is preloaded or moved into <head>.
 */
if (document.readyState === 'loading') {
  await new Promise((resolve) => {
    document.addEventListener(
      'DOMContentLoaded',
      resolve,
      {
        once: true,
      },
    );
  });
}

try {
  /**
   * Register exactly once. This supports normal page loads, module restoration,
   * SDSPA reconciliation and development cache-busting imports.
   */
  if (!reactiveComponents.has(Counter.key)) {
    reactiveComponents.register(
      Counter.key,
      Counter,
    );
  }

  /**
   * Booting performs the initial declarative scan. The boot function and
   * registry are both idempotent.
   */
  const registry = await bootReactiveComponents({
    root: document,
    observe: true,
  });

  /**
   * Defense in depth for a host inserted immediately before or during boot.
   * Duplicate mounting is prevented internally by the registry WeakMap.
   */
  await registry.mountAll(
    document,
    {
      name: Counter.key,
    },
  );

  const host = document.querySelector(
    '[data-rn-component="counter"]',
  );

  const instance = host
    ? registry.instance(host)
    : null;

  if (!host) {
    throw new Error(
      '[Counter] Declarative host [data-rn-component="counter"] was not found.',
    );
  }

  if (!instance) {
    throw new Error(
      '[Counter] The component host exists, but no component instance was mounted.',
    );
  }

  console.info(
    '[RawNode Reactive] Counter mounted.',
    {
      component: instance.key,
      id: instance.id,
      status: instance.status,
      count: instance.state.count,
      registry: registry.snapshot(),
    },
  );
} catch (error) {
  console.error(
    '[RawNode Reactive] Counter registration or mounting failed.',
    error,
  );

  const host = document.querySelector(
    '[data-rn-component="counter"]',
  );

  host?.setAttribute(
    'data-rn-component-state',
    'error',
  );

  throw error;
}

export {
  Counter,
};

export default reactiveComponents;