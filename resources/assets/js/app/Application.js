'use strict';

// resources/assets/js/app/Application.js
import { createReactiveRuntime } from '#reactive';
import { createStore } from '#mvc';
import { createAppRouter } from './router/index.js';
import { frontendConfig } from './config.js';
import { registerViews } from './views/index.js';
import { registerComponents } from './components/index.js';
import { registerFeatures } from './features/index.js';

export function createFrontendApplication(options = {}) {
  let state = 'created';
  let bootPromise = null;
  let closePromise = null;
  let runtime = null;
  let store = null;
  let router = null;

  return Object.freeze({
    get state() { return state; },
    get runtime() { return runtime; },
    get store() { return store; },
    get router() { return router; },

    async boot() {
      if (state === 'ready') return this;
      if (bootPromise) return bootPromise;
      if (state === 'closing' || state === 'closed') throw new Error('Frontend application is closing or closed.');

      bootPromise = (async () => {
        state = 'booting';
        runtime = createReactiveRuntime({
          profile: options.profile || frontendConfig.profile,
          buildId: document.documentElement.dataset.buildId || 'development',
          environment: document.documentElement.dataset.environment || frontendConfig.environment,
        });
        store = createStore({
          app: Object.freeze({ bootedAt: Date.now() }),
          ui: Object.freeze({ pending: false }),
        });
        await runtime.boot();
        registerViews(runtime);
        await registerComponents(runtime);
        await registerFeatures({ runtime, store });
        router = createAppRouter({ runtime, store });
        await router.start();
        state = 'ready';
        globalThis.dispatchEvent?.(new CustomEvent('rawnode:frontend:ready'));
        return this;
      })().catch(async (error) => {
        state = 'failed';
        await this.close(error).catch(() => {});
        throw error;
      });
      return bootPromise;
    },

    async close(reason = 'application close') {
      if (state === 'closed') return;
      if (closePromise) return closePromise;
      closePromise = (async () => {
        state = 'closing';
        await router?.close?.(reason);
        await store?.close?.(reason);
        await runtime?.close?.(reason);
        router = null; store = null; runtime = null;
        state = 'closed';
      })();
      return closePromise;
    },

    snapshot() {
      return Object.freeze({
        state,
        runtime: runtime?.snapshot?.() || null,
        router: router?.snapshot?.() || null,
        store: store?.snapshot?.() || null,
      });
    },
  });
}
