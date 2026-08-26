'use strict';

export class StorageMarkdownRenderer {
  constructor(options = {}) { this.viewResolver = options.viewResolver || (() => options.view || null); }
  async render(name, data = {}, options = {}) {
    const view = this.viewResolver();
    if (!view) throw new Error('RawNode View is unavailable.');
    if (typeof view.compileMarkdown === 'function') return view.compileMarkdown(name, data, options);
    if (typeof view.renderMarkdown === 'function') return view.renderMarkdown(name, data, options);
    if (typeof view.markdown === 'function') return view.markdown(name, data, options);
    throw new Error('RawNode View does not expose Markdown rendering.');
  }
}

export default StorageMarkdownRenderer;
