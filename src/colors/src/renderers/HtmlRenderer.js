'use strict';

import { isStyledText } from '../text/StyledText.js';

function isRuntime(value) {
  return !!(value && typeof value === 'object' && value.security && value.config);
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

function styleToCss(style) {
  const pipeline = style?.__rnc?.pipeline || style?.pipeline || [];
  const css = [];
  const decorations = [];
  for (const operation of pipeline) {
    if (operation.kind === 'fg') css.push(`color:rgb(${operation.data.r} ${operation.data.g} ${operation.data.b})`);
    else if (operation.kind === 'bg') css.push(`background-color:rgb(${operation.data.r} ${operation.data.g} ${operation.data.b})`);
    else if (operation.key === 'bold') css.push('font-weight:700');
    else if (operation.key === 'dim') css.push('opacity:.7');
    else if (operation.key === 'italic') css.push('font-style:italic');
    else if (operation.key === 'underline') decorations.push('underline');
    else if (operation.key === 'strikethrough') decorations.push('line-through');
    else if (operation.key === 'overline') decorations.push('overline');
    else if (operation.key === 'hidden') css.push('visibility:hidden');
  }
  if (decorations.length) css.push(`text-decoration:${decorations.join(' ')}`);
  return css.join(';');
}

export class HtmlRenderer {
  constructor(runtimeOrOptions = {}) {
    this.runtime = isRuntime(runtimeOrOptions) ? runtimeOrOptions : runtimeOrOptions.runtime || null;
    const options = isRuntime(runtimeOrOptions) ? {} : runtimeOrOptions;
    this.security = options.security || this.runtime?.security || null;
    this.resolveStyle = options.resolveStyle || ((value) => this.runtime?.resolveStyle?.(value) || value);
  }

  render(value, options = {}) {
    if (!isStyledText(value)) return escapeHtml(this.security?.strip?.(value) ?? value);
    return this._nodes(value.nodes, options);
  }

  _nodes(nodes, options) {
    let output = '';
    for (const node of nodes || []) {
      if (node.type === 'text') {
        const text = options.sanitize === false ? String(node.value ?? '') : (this.security?.sanitizeText?.(node.value) ?? node.value);
        output += escapeHtml(text);
      } else if (node.type === 'trusted') {
        // Trusted ANSI is trusted for terminal control, not trusted HTML.
        output += escapeHtml(this.security?.strip?.(node.value) ?? node.value);
      } else if (node.type === 'style') {
        const css = styleToCss(this.resolveStyle(node.style));
        const inner = this._nodes(node.children, options);
        output += css ? `<span style="${escapeHtml(css)}">${inner}</span>` : inner;
      } else if (node.type === 'link') {
        const url = this.security?.sanitizeUrl?.(node.url, { fallback: '#' }) || '#';
        output += `<a href="${escapeHtml(url)}" rel="noopener noreferrer">${this._nodes(node.children, options)}</a>`;
      }
    }
    return output;
  }
}

export default HtmlRenderer;
