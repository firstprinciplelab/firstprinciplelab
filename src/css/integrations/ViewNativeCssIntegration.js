'use strict';
import { createHash } from 'node:crypto';

const INSTALL_KEY = Symbol.for('rawnode.css.view.native.v1');
function escapeAttr(value) { return String(value ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }
function safeId(value) { const text = String(value || 'view-style').trim(); return text.replace(/[^A-Za-z0-9._-]/g, '-').slice(0, 160) || 'view-style'; }
function scopeId(id) { return `v-${createHash('sha256').update(String(id)).digest('hex').slice(0, 16)}`; }
function styleTag(entry, options = {}) { const nonce = options.nonce ? ` nonce="${escapeAttr(options.nonce)}"` : ''; const media = entry.media ? ` media="${escapeAttr(entry.media)}"` : ''; return `<style data-rn-view-css="${escapeAttr(entry.id)}" data-rn-css-hash="${entry.hash}"${media}${nonce}>${String(entry.cssText).replace(/<\/style/gi, '<\\/style')}</style>`; }

export class ViewNativeCssIntegration {
  constructor(options = {}) { this.view = options.view; this.css = options.css; this.directive = options.directive || 'cssscope'; this.globalDirective = options.globalDirective || 'cssglobal'; }
  install() {
    if (!this.view || !this.css) return this; if (this.view[INSTALL_KEY]) return this.view[INSTALL_KEY];
    const renderScoped = async (id, source, options = {}) => { const name = safeId(id); const sid = options.scopeId || scopeId(name); const entry = await this.css.styleAsync(`view-${name}`, String(source || ''), { scoped: true, scopeId: sid, owner: options.owner || `view:${name}`, critical: options.critical !== false, collect: options.collect !== false, media: options.media || null, dependencies: options.dependencies || [] }); return `${styleTag(entry, options)}<div ${entry.scopeAttribute || this.css.configuration.get('scopeAttribute')}="${escapeAttr(sid)}" data-rn-view-css-scope="${escapeAttr(name)}">`; };
    const renderGlobal = async (id, source, options = {}) => { const name = safeId(id); const entry = await this.css.styleAsync(`view-global-${name}`, String(source || ''), { scoped: false, owner: options.owner || `view:${name}`, critical: options.critical !== false, collect: options.collect !== false, media: options.media || null, dependencies: options.dependencies || [] }); return styleTag(entry, options); };
    this.view.helper?.('__rn_css_scope_start', renderScoped); this.view.helper?.('__rn_css_global', renderGlobal);
    this.view.directive?.(this.directive, (args) => `_out += await data.__rn_css_scope_start(${String(args || '')});`);
    this.view.directive?.(`end${this.directive}`, () => `_out += '</div>';`);
    this.view.directive?.(this.globalDirective, (args) => `_out += await data.__rn_css_global(${String(args || '')});`);
    const installed = Object.freeze({ renderScoped, renderGlobal, dispose() {} }); try { Object.defineProperty(this.view, INSTALL_KEY, { configurable: true, value: installed }); } catch {} return installed;
  }
}
export function installViewNativeCssIntegration(view, css, options = {}) { return new ViewNativeCssIntegration({ view, css, ...options }).install(); }
export default ViewNativeCssIntegration;
