'use strict';

import { effect } from '#reactivity';
import { el, icon, listen } from './dom.js';

export function installToastStack(store, target = document.querySelector('#rmvc-toast-stack')) {
  if (!target) return () => {};
  const notifications = store.select('notifications');
  const rendered = new Set();
  const cleanups = new Map();

  const stop = effect(() => {
    for (const note of notifications() || []) {
      if (rendered.has(note.id)) continue;
      rendered.add(note.id);
      const toast = createToast(note);
      target.append(toast);

      const remove = () => {
        cleanups.get(note.id)?.();
        cleanups.delete(note.id);
        toast.remove();
        rendered.delete(note.id);
        store.removeNotification(note.id);
      };
      cleanups.set(note.id, listen(toast.querySelector('[data-toast-close]'), 'click', remove));

      requestAnimationFrame(() => toast.classList.add('show'));
    }
  });

  return () => {
    stop?.();
    for (const cleanup of cleanups.values()) cleanup?.();
    cleanups.clear();
    rendered.clear();
    target.replaceChildren();
  };
}

function createToast(note) {
  const tone = {
    success: 'success',
    error: 'danger',
    danger: 'danger',
    warning: 'warning',
    info: 'info',
  }[note.type] || 'primary';

  return el('div', {
    class: 'toast mb-3 show',
    role: 'status',
    'aria-live': 'polite',
    dataset: { toastId: note.id },
  },
    el('div', { class: 'toast-header' },
      el('span', { class: `avatar avatar-xs rounded bg-label-${tone} me-2` }, icon(note.type === 'success' ? 'check' : 'info-circle', 'icon-16px')),
      el('strong', { class: 'me-auto' }, 'RawNode RMVC'),
      el('small', { class: 'text-body-secondary' }, 'now'),
      el('button', {
        type: 'button',
        class: 'btn-close ms-2',
        dataset: { toastClose: '1' },
        'aria-label': 'Close notification',
      }),
    ),
    el('div', { class: 'toast-body' }, note.text),
  );
}
