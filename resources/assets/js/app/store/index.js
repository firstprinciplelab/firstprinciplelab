'use strict';

// resources/assets/js/app/store/index.js
import { createStore } from '#mvc';

export function createAppStore(initialState = {}) {
  return createStore({
    app: { name: 'RawNode Frontend', ...initialState.app },
    auth: { user: null, ...initialState.auth },
    ui: { pending: false, sidebarOpen: true, ...initialState.ui },
  });
}
