'use strict';

import { signal, effect, batch } from '#reactivity';

const KEY = Symbol.for('RawNode.Docs.LocalState.v1');

export function createDocsLocalState() {
  if (globalThis[KEY]) return globalThis[KEY];

  const theme = signal(readStorage('rawnode.docs.theme') || document.documentElement.dataset.bsTheme || 'light');
  const sidebarOpen = signal(false);
  const searchOpen = signal(false);
  const online = signal(typeof navigator === 'undefined' ? true : navigator.onLine !== false);
  const activeHeading = signal('');

  const stopTheme = effect(() => {
    const value = ['light', 'dark', 'system'].includes(theme()) ? theme() : 'light';
    const resolved = value === 'system' && globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : value === 'system' ? 'light' : value;
    document.documentElement.dataset.bsTheme = resolved;
    document.documentElement.dataset.rnDocsTheme = value;
    writeStorage('rawnode.docs.theme', value);
  });

  const state = Object.freeze({
    theme,
    sidebarOpen,
    searchOpen,
    online,
    activeHeading,
    setTheme(value) { theme(String(value || 'light')); },
    toggleTheme() { theme(theme() === 'dark' ? 'light' : 'dark'); },
    openSidebar() { sidebarOpen(true); document.documentElement.classList.add('layout-menu-expanded'); },
    closeSidebar() { sidebarOpen(false); document.documentElement.classList.remove('layout-menu-expanded'); },
    toggleSidebar() { sidebarOpen() ? this.closeSidebar() : this.openSidebar(); },
    setOnline(value) { online(value === true); },
    resetPage() { batch(() => { activeHeading(''); }); },
    dispose() { try { stopTheme?.(); } catch {} },
  });

  try { Object.defineProperty(globalThis, KEY, { value: state, enumerable: false, configurable: false, writable: false }); }
  catch { globalThis[KEY] = state; }
  return state;
}

function readStorage(key) { try { return localStorage.getItem(key); } catch { return null; } }
function writeStorage(key, value) { try { localStorage.setItem(key, String(value)); } catch {} }

export default createDocsLocalState;
