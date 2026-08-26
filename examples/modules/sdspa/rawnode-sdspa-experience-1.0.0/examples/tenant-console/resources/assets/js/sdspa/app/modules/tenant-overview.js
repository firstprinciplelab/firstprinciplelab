'use strict';

export async function mount({ root, signal, navigationId }) {
  const target = root?.querySelector?.('[data-tenant-overview]');
  if (!target) return null;
  const controller = new AbortController();
  signal?.addEventListener?.('abort', () => controller.abort(signal.reason), { once: true });
  target.dataset.navigationId = String(navigationId || '');
  target.addEventListener('click', () => {}, { signal: controller.signal });
  return () => {
    controller.abort();
    delete target.dataset.navigationId;
  };
}

export async function unmount({ root }) {
  root?.querySelector?.('[data-tenant-overview]')?.removeAttribute?.('data-navigation-id');
}
