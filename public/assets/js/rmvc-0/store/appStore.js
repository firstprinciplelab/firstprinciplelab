'use strict';

import { createStore } from '#mvc';

export const appStore = createStore({
  id: 'rawnode-rmvc-vuexy',
  profile: 'enterprise',

  defaults: {
    user: {
      id: 'demo-user',
      name: 'RawNode Developer',
      roles: ['admin'],
    },
    theme: 'dark',
    density: 'compact',
    sidebarCollapsed: false,
    projectCount: 0,
  },

  app: {
    maxItems: 2_000,
    maxBytes: 16 * 1024 * 1024,
    ttl: 0,
    persist: true,
    persistKey: 'rawnode_rmvc_state',
    broadcast: true,
  },

  ui: {
    maxItems: 500,
    maxBytes: 4 * 1024 * 1024,
  },

  models: {
    maxItems: 10_000,
    maxBytes: 64 * 1024 * 1024,
    ttl: 10 * 60 * 1000,
    persist: true,
    persistKey: 'rawnode_rmvc_models',
    broadcast: true,
  },

  // Vault usage is demonstrated in the enterprise guide. Keep the runnable
  // example frictionless by not requiring a passphrase at startup.
  vault: false,

  notifications: {
    maxItems: 100,
  },
});

appStore.registerModule('projects', ({ store, namespace }) => ({
  selected: namespace.select('selected'),

  select(project) {
    namespace.set('selected', project?.toJSON?.() || project || null);
    return project;
  },

  clearSelection() {
    namespace.del('selected');
  },

  setCount(count) {
    store.set('projectCount', Math.max(0, Number(count) || 0));
  },
}));

export default appStore;
