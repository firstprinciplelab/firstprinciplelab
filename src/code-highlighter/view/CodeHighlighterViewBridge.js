'use strict';

export class CodeHighlighterViewBridge {
  constructor(options = {}) { this.manager = options.manager; if (!this.manager) throw new TypeError('CodeHighlighterViewBridge requires a manager.'); }

  helpers() {
    return Object.freeze({
      highlightCode: (source, language, options = {}) => this.manager.highlight(source, language, options),
      codeBlock: (source, options = {}) => this.manager.renderCodeBlock(source, options),
      docsCode: (source, options = {}) => this.manager.renderCodeBlock(source, options),
    });
  }

  register(view) {
    if (!view) return false;
    const helpers = this.helpers();
    for (const [name, helper] of Object.entries(helpers)) {
      if (typeof view.helper === 'function') view.helper(name, helper);
      else if (typeof view.addHelper === 'function') view.addHelper(name, helper);
      else if (view.helpers && typeof view.helpers === 'object') view.helpers[name] = helper;
    }
    return true;
  }

  attachResponse(response) {
    if (!response || response.docsCode) return response;
    Object.defineProperty(response, 'docsCode', { configurable: true, value: (source, options = {}) => this.manager.renderCodeBlock(source, options) });
    return response;
  }
}
export default CodeHighlighterViewBridge;
