'use strict';

export function mountOfflineStatus(context = {}) {
  const controller = new AbortController();
  const signal = controller.signal;
  const state = context.state;
  const update = () => {
    const online = navigator.onLine !== false;
    state?.setOnline?.(online);
    document.documentElement.dataset.rnOnline = online ? 'true' : 'false';
    const status = document.querySelector('[data-rn-live-connection-status]');
    if (status && !online) status.textContent = 'Offline';
  };
  globalThis.addEventListener('online', update, { signal });
  globalThis.addEventListener('offline', update, { signal });
  update();
  return () => controller.abort();
}
export default mountOfflineStatus;
