'use strict';

export class EditorMarkdownAdapter {
  constructor(options = {}) { this.viewResolver = options.viewResolver || (() => null); }
  async compile(viewName, data = {}, options = {}) {
    const view = options.view || this.viewResolver?.();
    if (!view) throw new Error('RawNode View is required for Markdown view compilation.');
    if (typeof view.compileMarkdown === 'function') return view.compileMarkdown(viewName, data, options);
    if (typeof view.renderMarkdown === 'function') return { html: await view.renderMarkdown(viewName, data, options), markdown: null, meta: {} };
    throw new Error('RawNode View Markdown APIs are unavailable.');
  }
}
export default EditorMarkdownAdapter;
