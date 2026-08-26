'use strict';

import { StyledText, isStyledText } from '../text/StyledText.js';
import { compilePipeline } from '../submodules/colors/style/index.js';

function isRuntime(value) {
  return !!(value && typeof value === 'object' && value.config && value.security && value.capability);
}

export class AnsiRenderer {
  constructor(runtimeOrOptions = {}) {
    this.runtime = isRuntime(runtimeOrOptions) ? runtimeOrOptions : runtimeOrOptions.runtime || null;
    const options = isRuntime(runtimeOrOptions) ? {} : runtimeOrOptions;
    this.security = options.security || this.runtime?.security || null;
    this.resolveStyle = options.resolveStyle || ((value) => this.runtime?.resolveStyle?.(value) || value);
  }

  render(value, options = {}) {
    if (this.security?.isTrustedAnsi?.(value)) return String(value);
    if (!isStyledText(value)) {
      return options.sanitize === false ? String(value ?? '') : (this.security?.sanitizeText?.(value) ?? String(value ?? ''));
    }
    const level = Number.isInteger(options.level)
      ? options.level
      : Number.isInteger(options.forceLevel)
        ? options.forceLevel
        : this.runtime?.capability?.level?.(options.stream) ?? 0;
    return this._nodes(value.nodes, level, options, []);
  }

  _nodes(nodes, level, options, active) {
    let output = '';
    for (const node of nodes || []) {
      if (node.type === 'text') {
        output += options.sanitize === false
          ? String(node.value ?? '')
          : (this.security?.sanitizeText?.(node.value) ?? String(node.value ?? ''));
        continue;
      }

      if (node.type === 'trusted') {
        const value = node.value;
        output += this.security?.isTrustedAnsi?.(value)
          ? String(value)
          : (this.security?.strip?.(value) ?? String(value ?? ''));
        continue;
      }

      if (node.type === 'style') {
        const style = this.resolveStyle(node.style);
        const pipeline = style?.__rnc?.pipeline || style?.pipeline || [];
        if (!pipeline.length || level === 0) {
          output += this._nodes(node.children, level, options, active);
          continue;
        }
        const compiled = compilePipeline(pipeline, level, this.runtime?.styleEnv, {
          optimize: this.runtime?.config?.get?.('optimizePipelines') === true,
        });
        output += compiled.open;
        output += this._nodes(node.children, level, options, [...active, compiled]);
        output += compiled.close;
        // A nested selective close may have reset one of the parent attributes.
        // Reopen the active parent state so following siblings remain styled.
        if (active.length) output += active.map((entry) => entry.open).join('');
        continue;
      }

      if (node.type === 'link') {
        const text = this._nodes(node.children, level, options, active);
        const enabled = options.hyperlinks === true
          || (options.hyperlinks !== false && this.runtime?.capability?.supportsHyperlinks?.(options.stream));
        output += this.security?.hyperlink?.(text, node.url, enabled, { trustedText: true }) ?? text;
      }
    }
    return output;
  }
}

export default AnsiRenderer;
