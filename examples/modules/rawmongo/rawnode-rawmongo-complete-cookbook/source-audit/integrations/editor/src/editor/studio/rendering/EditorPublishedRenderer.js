'use strict';

export class EditorPublishedRenderer {
  constructor(options = {}) { this.viewResolver = options.viewResolver || (() => null); this.namespace = options.namespace || 'editor'; this.viewsPath = options.viewsPath || 'resources/views/editor'; this.registered = false; }
  registerNamespace(view = this.viewResolver?.()) {
    try { view?.namespace?.(this.namespace, this.viewsPath); this.registered = true; } catch {}
    return this.registered;
  }
  inspect() { return Object.freeze({ namespace: this.namespace, viewsPath: this.viewsPath, registered: this.registered }); }
  async render(snapshot, options = {}) {
    const format = String(options.format || 'html');
    const content = snapshot?.formats?.[format] ?? null;
    if (format !== 'html' || options.wrap === false) return content;
    const view = options.view || this.viewResolver?.();
    this.registerNamespace();
    const wrapper = options.viewName || snapshot?.metadata?.publishedView || null;
    if (!wrapper || typeof view?.render !== 'function') return content;
    return view.render(wrapper, { publication: snapshot, content, formats: snapshot.formats, metadata: snapshot.metadata }, { hydrate: false, target: 'ssr' });
  }
}
export default EditorPublishedRenderer;
