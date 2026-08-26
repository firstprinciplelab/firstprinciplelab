'use strict';

import { assertPayloadBytes } from '../shared/safe.js';

export class LiveMorphAdapter {
  constructor(options = {}) {
    this.ownership = options.ownership || null;
    this.lifecycle = options.lifecycle || null;
    this.diagnostics = options.diagnostics || null;
    this.morph = options.morph || null;
    this.directiveAdapter = options.directiveAdapter || null;
    this.maxHtmlBytes = Number(options.maxHtmlBytes) || 2 * 1024 * 1024;
    this._morphPromise = null;
    this._directivePromise = null;
  }

  async resolveMorph() {
    if (typeof this.morph === 'function') return this.morph;
    if (typeof globalThis.rawnodelivedom === 'function') return globalThis.rawnodelivedom;
    if (!this._morphPromise) {
      this._morphPromise = import('#dom')
        .then((module) => module.default || module.rawnodelivedom || module.morph || null)
        .catch(() => null);
    }
    this.morph = await this._morphPromise;
    return this.morph;
  }

  async resolveDirectives() {
    if (this.directiveAdapter) return this.directiveAdapter;
    if (!this._directivePromise) {
      this._directivePromise = Promise.all([
        import('#directives').catch(() => null),
        import('#reactive-live-dom').catch(() => null),
      ]).then(([directives, bridge]) => ({ directives, bridge }));
    }
    this.directiveAdapter = await this._directivePromise;
    return this.directiveAdapter;
  }

  async patch(root, html, options = {}) {
    if (!root) throw Object.assign(new Error('Patch root is required.'), { code: 'LIVE_PATCH_ROOT_REQUIRED' });
    assertPayloadBytes(html, options.maxHtmlBytes || this.maxHtmlBytes, 'Live HTML patch');
    const started = now();
    const actorRoot = options.actorRoot || root;
    const morph = await this.resolveMorph();
    const directives = await this.resolveDirectives();
    const added = [];
    const discarded = [];

    await this.lifecycle?.emit?.('patch:dom:before', { root, componentId: options.componentId || null }, { clone: false });
    try {
      if (morph) {
        morph(root, html, {
          childrenOnly: options.childrenOnly === true,
          preserveFocus: false,
          preserveActiveValue: false,
          preserveScroll: false,
          getNodeKey: (node) => node?.getAttribute?.('data-rn-key') || node?.getAttribute?.('data-rn-stream-key') || node?.getAttribute?.('data-rn-cid') || node?.id || null,
          ignore: (node) => this.ownership?.isOpaque?.(node, actorRoot) === true,
          onBeforeElUpdated: (fromEl) => this.ownership?.shouldPreserve?.(fromEl, actorRoot) !== true,
          onBeforeElChildrenUpdated: (fromEl) => this.ownership?.shouldPreserve?.(fromEl, actorRoot) !== true,
          onBeforeNodeDiscarded: (node) => {
            if (node?.nodeType === 1 && this.ownership?.shouldPreserve?.(node, actorRoot)) return false;
            discarded.push(node);
            try { directives?.directives?.disposeNode?.(node); } catch {}
            try { directives?.bridge?.disposeTree?.(node); } catch {}
            return true;
          },
          onNodeAdded: (node) => { added.push(node); options.onNodeAdded?.(node); },
          onNodeMoved: (node) => options.onNodeMoved?.(node),
          onElUpdated: (node) => options.onElUpdated?.(node),
        });
      } else {
        if (options.childrenOnly === true) root.innerHTML = String(html || '');
        else {
          const next = parseRoot(root, html);
          if (next && typeof root.replaceWith === 'function') root.replaceWith(next);
          else root.innerHTML = String(html || '');
        }
      }

      const currentRoot = options.resolveRoot?.() || root;
      try { directives?.directives?.applyDirectivesTree?.(currentRoot, options.reactiveContext || {}, { source: 'rawnode-live' }); } catch {}
      try { await directives?.bridge?.rebindTree?.(currentRoot, options.reactiveContext || {}); } catch {}
      this.diagnostics?.inc?.('patch_dom_total');
      this.diagnostics?.time?.('patch_dom_duration_ms', now() - started);
      return { root: currentRoot, added, discarded, durationMs: now() - started, morphed: !!morph };
    } catch (error) {
      this.diagnostics?.inc?.('patch_dom_errors_total');
      this.diagnostics?.record?.('patch:dom:error', { componentId: options.componentId || null, error: error?.message || String(error) });
      throw error;
    } finally {
      await this.lifecycle?.emit?.('patch:dom:after', { root, componentId: options.componentId || null, durationMs: now() - started }, { clone: false });
    }
  }
}

function parseRoot(root, html) {
  const document = root.ownerDocument || globalThis.document;
  if (!document?.createElement) return null;
  const template = document.createElement('template');
  template.innerHTML = String(html || '').trim();
  return template.content?.firstElementChild || template.firstElementChild || null;
}
function now() { return globalThis.performance?.now?.() ?? Date.now(); }

export default LiveMorphAdapter;
