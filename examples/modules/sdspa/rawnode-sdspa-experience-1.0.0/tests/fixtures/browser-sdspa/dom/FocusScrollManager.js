import { elementPath } from '../support/dom.js';

export class FocusScrollManager {
  constructor(options = {}) {
    this.document = options.document || document;
    this.window = options.window || window;
    this.announcer = null;
  }

  capture(page) {
    const target = this.document.querySelector(page?.layout?.pageTarget || '#app');
    const active = this.document.activeElement;
    return {
      x: this.window.scrollX,
      y: this.window.scrollY,
      focus: active && active !== this.document.body ? elementPath(active, target || this.document) : null,
      focusKey: active?.getAttribute?.('data-rn-focus-key') || active?.id || active?.getAttribute?.('name') || null,
      form: captureFormState(target),
    };
  }

  restoreFormState(state, page) {
    if (!state?.form) return;
    const target = this.document.querySelector(page.layout.pageTarget || '#app');
    for (const entry of state.form) {
      const node = target?.querySelector(entry.selector);
      if (!node || node.dataset.rnResetOnNavigate === 'true') continue;
      if ('value' in entry) node.value = entry.value;
      if ('checked' in entry) node.checked = entry.checked;
      if ('selectedIndex' in entry) node.selectedIndex = entry.selectedIndex;
    }
  }

  async afterCommit(page, options = {}) {
    const saved = options.saved || null;
    const popstate = options.popstate === true;
    if (page.focus?.restore !== false && saved?.focus) {
      const target = this.document.querySelector(page.layout.pageTarget || '#app');
      const candidate = safeQuery(target, saved.focus) || findByKey(target, saved.focusKey);
      if (candidate) focusWithoutScroll(candidate);
    }
    if (page.focus?.target) focusWithoutScroll(this.document.querySelector(page.focus.target));
    else if (page.focus?.autofocus !== false) focusWithoutScroll(this.document.querySelector(`${page.layout.pageTarget || '#app'} [autofocus]`));

    if (popstate && page.scroll?.restore !== false && saved) this.window.scrollTo(saved.x || 0, saved.y || 0);
    else if (location.hash && page.scroll?.anchor !== false) this.document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView?.();
    else if (page.scroll?.preserve !== false && options.preserve?.x != null) this.window.scrollTo(options.preserve.x, options.preserve.y);
    else if (page.scroll?.topOnNavigate !== false) this.window.scrollTo(0, 0);

    if (page.focus?.announce !== false) this.announce(page.title || this.document.title || 'Page loaded');
  }

  announce(text) {
    if (!this.announcer) {
      const node = this.document.createElement('div');
      node.id = 'rn-sdspa-announcer';
      node.setAttribute('role', 'status');
      node.setAttribute('aria-live', 'polite');
      node.setAttribute('aria-atomic', 'true');
      node.dataset.rnPersist = 'sdspa-announcer';
      Object.assign(node.style, { position: 'absolute', width: '1px', height: '1px', padding: '0', margin: '-1px', overflow: 'hidden', clip: 'rect(0,0,0,0)', whiteSpace: 'nowrap', border: '0' });
      this.document.body.append(node);
      this.announcer = node;
    }
    this.announcer.textContent = '';
    requestAnimationFrame(() => { this.announcer.textContent = String(text || 'Page loaded'); });
  }
}

function captureFormState(root) {
  if (!root) return [];
  const output = [];
  for (const node of root.querySelectorAll('input[name],textarea[name],select[name],[data-rn-form-key]')) {
    const key = node.getAttribute('data-rn-form-key') || node.getAttribute('name') || node.id;
    if (!key || node.type === 'password' || node.dataset.rnPersistValue === 'false') continue;
    const selector = node.id ? `#${escapeValue(node.id)}` : `[name="${escapeValue(key)}"]`;
    output.push({ selector, value: node.value, checked: node.checked, selectedIndex: node.selectedIndex });
  }
  return output;
}
function safeQuery(root, selector) { try { return root?.querySelector(selector) || null; } catch { return null; } }
function findByKey(root, key) { if (!root || !key) return null; return safeQuery(root, `#${escapeValue(key)},[data-rn-focus-key="${escapeValue(key)}"],[name="${escapeValue(key)}"]`); }
function focusWithoutScroll(node) { try { node?.focus?.({ preventScroll: true }); } catch { try { node?.focus?.(); } catch {} } }
function escapeValue(value) { return globalThis.CSS?.escape ? CSS.escape(String(value)) : String(value).replace(/[^A-Za-z0-9_-]/g, '\\$&'); }

export default FocusScrollManager;
