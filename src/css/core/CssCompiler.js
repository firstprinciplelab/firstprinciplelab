'use strict';

import { createHash } from 'node:crypto';
import { scopeCss } from './CssScope.js';

function minifyCss(input) {
  return String(input).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ').replace(/\s*([{}:;,>+~])\s*/g, '$1').replace(/;}/g, '}').trim();
}
function digest(value) { return createHash('sha256').update(String(value)).digest('hex'); }
function safeId(value) { return String(value || '').trim().replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'sheet'; }

export class CssCompiler {
  constructor(options = {}) { this.options = { ...options }; this.metrics = options.metrics || null; }
  compile(source, options = {}) {
    const started = performance.now();
    const id = safeId(options.id || `css-${digest(source).slice(0, 12)}`);
    const scopeId = options.scopeId || (options.scoped === false ? null : `${id}-${digest(source).slice(0, 8)}`);
    const attribute = options.scopeAttribute || this.options.scopeAttribute || 'data-rn-css-scope';
    const selector = scopeId ? `[${attribute}="${scopeId}"]` : null;
    let cssText = String(source ?? '');
    const security = { ...(this.options.security || {}), ...(options.security || {}) };
    if (selector && options.scoped !== false) cssText = scopeCss(cssText, selector, { ...security, maxSourceBytes: options.maxSourceBytes || this.options.maxSourceBytes, maxSelectorBytes: options.maxSelectorBytes || this.options.maxSelectorBytes });
    if (options.minify ?? this.options.minify) cssText = minifyCss(cssText);
    const output = Object.freeze({ id, scopeId, scopeAttribute: scopeId ? attribute : null, selector, cssText, bytes: Buffer.byteLength(cssText), hash: digest(cssText), durationMs: performance.now() - started });
    this.metrics?.inc?.('compile_total'); this.metrics?.observe?.('compile_duration_ms', output.durationMs); this.metrics?.observe?.('compiled_bytes', output.bytes);
    return output;
  }
}

export { minifyCss };
export default CssCompiler;
