'use strict';

const HTMLElementBase = typeof HTMLElement === 'undefined' ? class {} : HTMLElement;

/**
 * Dependency-free fallback for RawNode's richer <docs-code> component.
 * Existing applications keep their registered docs-code implementation; this
 * element is installed only when no implementation has already been defined.
 */
export class EditorCodePreview extends HTMLElementBase {
  static get observedAttributes() {
    return ['lang', 'language', 'theme', 'line-numbers', 'wrap'];
  }

  constructor() {
    super();
    if (typeof this.attachShadow === 'function') this.attachShadow({ mode: 'open' });
  }

  connectedCallback() {
    this.refresh();
  }

  attributeChangedCallback() {
    if (this.isConnected) this.refresh();
  }

  source() {
    const script = this.querySelector?.('script[type="text/plain"]');
    return String(script?.textContent ?? this.textContent ?? '');
  }

  refresh() {
    if (!this.shadowRoot || typeof document === 'undefined') return this;

    const source = this.source();
    const language = String(this.getAttribute('lang') || this.getAttribute('language') || 'text');
    const lineNumbers = this.hasAttribute('line-numbers');
    const wrap = this.hasAttribute('wrap');
    const theme = String(this.getAttribute('theme') || 'vs-modern');

    const style = document.createElement('style');
    style.textContent = `
:host { display: block; color-scheme: light dark; }
figure { margin: 0; position: relative; border-radius: 10px; overflow: auto; background: var(--rn-code-bg, #0f172a); color: var(--rn-code-fg, #e2e8f0); border: 1px solid rgba(148,163,184,.22); }
figure[data-theme*="light"] { --rn-code-bg: #f8fafc; --rn-code-fg: #0f172a; }
figcaption { position: sticky; left: 0; top: 0; z-index: 1; padding: 5px 10px; font: 600 .68rem/1.2 ui-sans-serif, system-ui, sans-serif; letter-spacing: .04em; text-transform: uppercase; color: #94a3b8; background: color-mix(in srgb, var(--rn-code-bg) 90%, transparent); border-bottom: 1px solid rgba(148,163,184,.16); }
pre { margin: 0; padding: 12px 14px; min-width: max-content; font: .86rem/1.58 ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; tab-size: 2; }
pre[data-wrap] { min-width: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
code { counter-reset: rn-code-line; display: block; }
.line { display: block; min-height: 1.58em; white-space: pre; }
pre[data-wrap] .line { white-space: pre-wrap; }
code[data-line-numbers] .line { counter-increment: rn-code-line; }
code[data-line-numbers] .line::before { content: counter(rn-code-line); display: inline-block; width: 3.2em; margin-right: 1em; color: #64748b; text-align: right; user-select: none; }
`;

    const figure = document.createElement('figure');
    figure.dataset.theme = theme;
    const caption = document.createElement('figcaption');
    caption.textContent = language;
    const pre = document.createElement('pre');
    if (wrap) pre.dataset.wrap = '';
    const code = document.createElement('code');
    code.dataset.language = language;
    if (lineNumbers) code.dataset.lineNumbers = '';

    const lines = source.split('\n');
    const fragment = document.createDocumentFragment();
    for (const line of lines) {
      const row = document.createElement('span');
      row.className = 'line';
      row.textContent = line || ' ';
      fragment.appendChild(row);
    }
    code.appendChild(fragment);
    pre.appendChild(code);
    figure.append(caption, pre);
    this.shadowRoot.replaceChildren(style, figure);
    return this;
  }
}

export default EditorCodePreview;
