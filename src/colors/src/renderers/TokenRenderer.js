'use strict';

import { isStyledText } from '../text/StyledText.js';

function isRuntime(value) {
  return !!(value && typeof value === 'object' && value.security && value.config);
}

function describeStyle(style) {
  const pipeline = style?.__rnc?.pipeline || style?.pipeline || [];
  return pipeline.map((operation) => operation.describe?.() || {
    kind: operation.kind,
    key: operation.key,
    data: operation.data,
  });
}

export class TokenRenderer {
  constructor(runtimeOrOptions = {}) {
    this.runtime = isRuntime(runtimeOrOptions) ? runtimeOrOptions : runtimeOrOptions.runtime || null;
    const options = isRuntime(runtimeOrOptions) ? {} : runtimeOrOptions;
    this.security = options.security || this.runtime?.security || null;
    this.resolveStyle = options.resolveStyle || ((value) => this.runtime?.resolveStyle?.(value) || value);
  }

  render(value, options = {}) {
    if (!isStyledText(value)) {
      return [{ type: 'text', value: this.security?.strip?.(value) ?? String(value ?? '') }];
    }
    return this._nodes(value.nodes, options);
  }

  _nodes(nodes, options) {
    return (nodes || []).map((node) => {
      if (node.type === 'text') return {
        type: 'text',
        value: options.sanitize === false ? String(node.value ?? '') : (this.security?.sanitizeText?.(node.value) ?? String(node.value ?? '')),
      };
      if (node.type === 'trusted') return {
        type: 'text',
        value: this.security?.strip?.(node.value) ?? String(node.value ?? ''),
        trustedAnsi: true,
      };
      if (node.type === 'style') return {
        type: 'style',
        style: describeStyle(this.resolveStyle(node.style)),
        children: this._nodes(node.children, options),
      };
      if (node.type === 'link') return {
        type: 'link',
        url: this.security?.sanitizeUrl?.(node.url, { fallback: null }),
        children: this._nodes(node.children, options),
      };
      return { type: 'unknown' };
    });
  }
}

export default TokenRenderer;
