'use strict';

// resources/assets/js/reactive/isomorphic/client/boot.js

import { router } from '../../providers/RouteServiceProvider.js';
import {
  bootReactiveComponents,
  stopReactiveComponents,
} from '../../component/client/boot.js';

const G = typeof globalThis !== 'undefined' ? globalThis : window;
const STATE_KEY = Symbol.for('RawNodeReactive.IsomorphicBootState');

function state() {
  if (!G[STATE_KEY]) {
    G[STATE_KEY] = {
      promise: null,
      handle: null,
      closed: false,
    };
  }

  return G[STATE_KEY];
}

/**
 * Boot RawNode Reactive exactly once for the current application shell.
 *
 * The class-based client component registry is booted for client SPA, server
 * Live, full-page SSR and SDSPA shells. RouteServiceProvider independently
 * chooses either its browser router or its passive server-navigation bridge.
 */
export async function boot(options = {}) {
  const current = state();
  if (current.handle && !current.closed) return current.handle;
  if (current.promise) return await current.promise;

  current.closed = false;
  current.promise = Promise.all([
    bootReactiveComponents({
      root: options.root || G.document,
      observe: options.observeComponents !== false,
    }),
    Promise.resolve(router.resolve()),
  ])
    .then(([components, handle]) => {
      current.handle = Object.freeze({
        components,
        router: handle || null,
        async close(reason = 'application shutdown') {
          await close(reason);
        },
      });
      return current.handle;
    })
    .finally(() => {
      current.promise = null;
    });

  return await current.promise;
}

/** Close the active router/passive bridge and component registry exactly once. */
export async function close(reason = 'application shutdown') {
  const current = state();
  if (current.closed) return;
  current.closed = true;

  if (current.promise) {
    try {
      await current.promise;
    } catch {}
  }

  const handle = current.handle;
  current.handle = null;
  const errors = [];

  try {
    if (typeof handle?.router?.destroy === 'function') {
      await handle.router.destroy(reason);
    } else if (typeof handle?.router?.close === 'function') {
      await handle.router.close(reason);
    }
  } catch (error) {
    errors.push(error);
  }

  try {
    await stopReactiveComponents({
      dispose: true,
      reason,
    });
  } catch (error) {
    errors.push(error);
  }

  if (errors.length === 1) throw errors[0];
  if (errors.length > 1) {
    throw new AggregateError(errors, 'RawNode Reactive isomorphic shutdown completed with errors.');
  }
}

// Auto-boot when included as a module script.
if (typeof window !== 'undefined') {
  boot().catch((error) => {
    console.error('[RawnodeReactive Isomorphic Boot] error:', error);
  });

  window.addEventListener(
    'pagehide',
    () => {
      void close('pagehide');
    },
    { once: true },
  );
}
