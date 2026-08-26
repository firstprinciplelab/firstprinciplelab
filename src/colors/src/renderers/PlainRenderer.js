'use strict';

import { isStyledText } from '../text/StyledText.js';

function isRuntime(value) {
  return !!(value && typeof value === 'object' && value.security && value.config);
}

export class PlainRenderer {
  constructor(runtimeOrOptions = {}) {
    this.runtime = isRuntime(runtimeOrOptions) ? runtimeOrOptions : runtimeOrOptions.runtime || null;
    const options = isRuntime(runtimeOrOptions) ? {} : runtimeOrOptions;
    this.security = options.security || this.runtime?.security || null;
  }

  render(value, options = {}) {
    if (!isStyledText(value)) return this.security?.strip?.(value) ?? String(value ?? '');
    return this._nodes(value.nodes, options);
  }

  _nodes(nodes, options) {
    let output = '';
    for (const node of nodes || []) {
      if (node.type === 'text') output += options.sanitize === false ? String(node.value ?? '') : (this.security?.sanitizeText?.(node.value) ?? String(node.value ?? ''));
      else if (node.type === 'trusted') output += this.security?.strip?.(node.value) ?? String(node.value ?? '');
      else if (node.children) output += this._nodes(node.children, options);
    }
    return output;
  }
}

export default PlainRenderer;
