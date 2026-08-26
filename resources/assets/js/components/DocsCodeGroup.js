// resources/assets/js/components/DocsCodeGroup.js
'use strict';

import { applyCspNonce, setTrustedHtml } from '../highlighter/browser/TrustedDom.js';

/** Accessible tab coordinator for multiple <docs-code> examples. */
export default class DocsCodeGroup extends HTMLElement {
  static get observedAttributes() { return ['selected', 'sync-key', 'persist']; }

  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._observer = null;
    this._boundClick = (event) => { const index = Number(event.target?.closest?.('[data-index]')?.dataset?.index); if (Number.isInteger(index)) this.select(index, { focus: true, source: 'user' }); };
    this._boundKeydown = (event) => this.handleKeydown(event);
  }

  connectedCallback() {
    this.renderShell();
    this._observer ||= new MutationObserver(() => this.refresh());
    this._observer.observe(this, { childList: true, subtree: false, attributes: true, attributeFilter: ['file', 'title', 'lang', 'data-label'] });
    this.refresh();
  }
  disconnectedCallback() { this._observer?.disconnect(); this._observer = null; }
  attributeChangedCallback() { if (this.isConnected) this.refresh(); }

  get items() { return [...this.children].filter((node) => node.matches?.('docs-code')); }

  refresh() {
    const items = this.items;
    const selected = this.resolveSelected(items.length);
    setTrustedHtml(this._tabs, items.map((item, index) => {
      const label = item.getAttribute('data-label') || item.getAttribute('file') || item.getAttribute('title') || (item.getAttribute('lang') || 'Code').toUpperCase();
      return `<button type="button" role="tab" data-index="${index}" id="${this.idFor('tab', index)}" aria-controls="${this.idFor('panel', index)}" aria-selected="${index === selected}" tabindex="${index === selected ? 0 : -1}">${escapeHtml(label)}</button>`;
    }).join(''));
    items.forEach((item, index) => {
      item.id ||= this.idFor('panel', index);
      item.setAttribute('role', 'tabpanel');
      item.setAttribute('aria-labelledby', this.idFor('tab', index));
      item.hidden = index !== selected;
      if (index === selected) item.removeAttribute('aria-hidden'); else item.setAttribute('aria-hidden', 'true');
    });
    this.dataset.selectedIndex = String(selected);
  }

  select(index, options = {}) {
    const items = this.items;
    if (!items.length) return false;
    const selected = Math.max(0, Math.min(items.length - 1, Number(index) || 0));
    this.setAttribute('selected', String(selected));
    this.persist(selected);
    this.refresh();
    if (options.focus) this._tabs.querySelector(`[data-index="${selected}"]`)?.focus?.();
    this.dispatchEvent(new CustomEvent('rawnode:code-group:change', { bubbles: true, composed: true, detail: { index: selected, item: items[selected], source: options.source || 'application' } }));
    return true;
  }

  handleKeydown(event) {
    const tabs = [...this._tabs.querySelectorAll('[role="tab"]')];
    const index = tabs.indexOf(event.target);
    if (index === -1) return;
    let next = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % tabs.length;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index - 1 + tabs.length) % tabs.length;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = tabs.length - 1;
    if (next != null) { event.preventDefault(); this.select(next, { focus: true, source: 'keyboard' }); }
  }

  resolveSelected(length) {
    if (!length) return 0;
    const stored = this.readPersisted();
    const requested = stored ?? Number(this.getAttribute('selected') || 0);
    return Number.isInteger(requested) ? Math.max(0, Math.min(length - 1, requested)) : 0;
  }
  storageKey() { const key = this.getAttribute('sync-key') || this.id; return key ? `rawnode-docs-code-group:${key}` : ''; }
  readPersisted() { if (!this.hasAttribute('persist')) return null; try { const value = Number(localStorage.getItem(this.storageKey())); return Number.isInteger(value) ? value : null; } catch { return null; } }
  persist(index) { if (!this.hasAttribute('persist')) return; try { localStorage.setItem(this.storageKey(), String(index)); } catch {} }
  idFor(type, index) { this._uid ||= `rn-code-group-${Math.random().toString(36).slice(2)}`; return `${this._uid}-${type}-${index}`; }

  renderShell() {
    if (this._tabs) return;
    setTrustedHtml(this.shadowRoot, `<style>
      :host{display:block;margin:1.5rem 0}.tabs{display:flex;gap:.35rem;overflow:auto;padding:.35rem;border:1px solid var(--rn-docs-border-strong,rgba(112,135,156,.28));border-bottom:0;border-radius:.75rem .75rem 0 0;background:var(--rn-docs-code-header,#101823)}
      button{appearance:none;border:1px solid transparent;border-radius:.45rem;padding:.45rem .7rem;color:var(--rn-docs-code-muted,#7f8c9f);background:transparent;font:600 .75rem/1.1 ui-monospace,monospace;cursor:pointer}
      button[aria-selected="true"]{color:var(--bs-primary,#69b957);border-color:var(--rn-docs-border-strong,rgba(112,135,156,.28));background:rgba(105,185,87,.12)}button:focus-visible{outline:2px solid var(--bs-primary,#69b957);outline-offset:2px}
      ::slotted(docs-code){margin-top:0;border-top-left-radius:0;border-top-right-radius:0}
    </style><div class="tabs" role="tablist" aria-label="Code examples"></div><slot></slot>`);
    applyCspNonce(this.shadowRoot.querySelector('style'), this);
    this._tabs = this.shadowRoot.querySelector('.tabs');
    this._tabs.addEventListener('click', this._boundClick);
    this._tabs.addEventListener('keydown', this._boundKeydown);
  }
}
function escapeHtml(value) { return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

if (typeof window !== 'undefined' && window.customElements && !window.customElements.get('docs-code-group')) window.customElements.define('docs-code-group', DocsCodeGroup);
