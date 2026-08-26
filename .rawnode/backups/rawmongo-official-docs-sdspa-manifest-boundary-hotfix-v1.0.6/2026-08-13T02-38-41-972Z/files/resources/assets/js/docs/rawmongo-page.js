'use strict';

const mounted = new WeakMap();

function copyButtons(root, signal) {
  const disposers = [];
  const timers = new Set();
  for (const block of root.querySelectorAll('pre')) {
    if (block.closest('[data-rn-no-copy]')) continue;
    const wrapper = block.parentElement;
    if (!wrapper || wrapper.querySelector(':scope > [data-rn-copy-code]')) continue;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'rn-rawmongo-copy-code';
    button.dataset.rnCopyCode = 'true';
    button.textContent = 'Copy';
    const handler = async () => {
      const text = block.textContent || '';
      try {
        await navigator.clipboard.writeText(text);
        button.textContent = 'Copied';
      } catch {
        button.textContent = 'Copy failed';
      }
      const timer = setTimeout(() => {
        timers.delete(timer);
        if (button.isConnected) button.textContent = 'Copy';
      }, 1400);
      timers.add(timer);
    };
    button.addEventListener('click', handler, { signal });
    wrapper.classList.add('rn-rawmongo-code-wrap');
    wrapper.insertBefore(button, block);
    disposers.push(() => button.remove());
  }
  return () => {
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
    disposers.forEach((dispose) => dispose());
  };
}

function markExternalLinks(root) {
  for (const link of root.querySelectorAll('a[href]')) {
    let url;
    try { url = new URL(link.href, location.href); } catch { continue; }
    if (url.origin === location.origin) continue;
    link.rel = 'noopener noreferrer';
    if (!link.hasAttribute('target')) link.target = '_blank';
  }
}

function decorate(root, signal) {
  root.dataset.rawmongoDocs = 'ready';
  markExternalLinks(root);
  const disposeCopy = copyButtons(root, signal);
  return () => {
    disposeCopy();
    delete root.dataset.rawmongoDocs;
  };
}

export function match(context = {}) {
  const url = String(context.url || context.navigation?.metadata?.url || location.pathname || '');
  return url.includes('/docs/1.x/rawmongo');
}

export async function mount(context = {}) {
  const root = context.root || context.target || document.querySelector('#app');
  if (!root) throw new Error('RawMongo docs page target is unavailable.');
  const controller = new AbortController();
  context.signal?.addEventListener?.('abort', () => controller.abort(context.signal.reason), { once: true });
  const cleanup = decorate(root, controller.signal);
  const record = { controller, cleanup };
  mounted.set(root, record);
  return () => {
    controller.abort();
    cleanup();
    mounted.delete(root);
  };
}

export async function update(context = {}) {
  const root = context.root || context.target || document.querySelector('#app');
  if (!root) return;
  const existing = mounted.get(root);
  existing?.controller?.abort?.();
  existing?.cleanup?.();
  const controller = new AbortController();
  context.signal?.addEventListener?.('abort', () => controller.abort(context.signal.reason), { once: true });
  mounted.set(root, { controller, cleanup: decorate(root, controller.signal) });
}

export async function unmount(context = {}) {
  const root = context.root || context.target || document.querySelector('#app');
  const record = root ? mounted.get(root) : null;
  record?.controller?.abort?.();
  record?.cleanup?.();
  if (root) mounted.delete(root);
}

export default { match, mount, update, unmount };
