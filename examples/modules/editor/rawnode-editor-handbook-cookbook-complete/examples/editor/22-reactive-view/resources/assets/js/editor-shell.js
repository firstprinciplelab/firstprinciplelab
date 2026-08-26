'use strict';

import {
  batch,
  computed,
  effect,
  onCleanup,
  signal,
} from '#reactivity';
import domx from '#domx';

/**
 * Reactive owns only the Studio shell. RawEditor remains the sole owner of the
 * editable canvas, selection, composition state, and keyed DOM projection.
 */
export function mountEditorShell({ root, editor = null } = {}) {
  if (!root) throw new TypeError('mountEditorShell requires a root element.');
  const editorElement = editor || root.querySelector('raw-editor');
  if (!editorElement) throw new Error('RawEditor element was not found.');

  const connection = signal('connecting');
  const pending = signal(0);
  const title = signal('Untitled');
  const message = computed(() => {
    if (connection() === 'offline') return `Offline — ${pending()} pending`;
    if (pending() > 0) return `Saving ${pending()} change(s)…`;
    return connection() === 'connected' ? 'Saved' : 'Ready';
  });

  const statusNode = root.querySelector('[data-editor-status]');
  const titleNode = root.querySelector('[data-editor-title]');
  const disposers = [];

  const listen = (name, handler) => {
    editorElement.addEventListener(name, handler);
    disposers.push(() => editorElement.removeEventListener(name, handler));
  };

  listen('raw-editor:loaded', (event) => batch(() => {
    title(event.detail?.document?.title || 'Untitled');
    pending(Number(event.detail?.restoredOperations || 0));
    connection('connected');
  }));
  listen('raw-editor:change', (event) => {
    pending(Number(event.detail?.pending || editorElement.getPendingOperations?.().length || 1));
  });
  listen('raw-editor:saved', (event) => batch(() => {
    pending(Number(event.detail?.pending || 0));
    connection('connected');
  }));
  listen('raw-editor:realtime-status', (event) => {
    const state = event.detail?.status || event.detail?.state || event.detail;
    connection(state === 'disconnected' ? 'offline' : String(state || 'connected'));
  });

  const stop = effect(() => {
    if (statusNode) domx(statusNode).text(message());
    if (titleNode) domx(titleNode).text(title());
  });
  disposers.push(stop);

  const destroy = () => {
    for (const dispose of disposers.splice(0).reverse()) dispose?.();
  };
  onCleanup(destroy);

  return Object.freeze({
    connection,
    pending,
    title,
    message,
    destroy,
  });
}

export default mountEditorShell;
