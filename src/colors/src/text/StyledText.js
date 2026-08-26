'use strict';

import { stripAnsi } from '../core/ansi/AnsiParser.js';

function isTrustedAnsiLike(value) {
  return Boolean(value && typeof value === 'object' && value.__rawnodeTrustedAnsi === true);
}

function textNode(value) {
  return Object.freeze({ type: 'text', value: String(value ?? '') });
}

function trustedNode(value) {
  return Object.freeze({ type: 'trusted', value });
}

function flattenParts(input, out) {
  for (const part of input) {
    if (Array.isArray(part)) flattenParts(part, out);
    else if (part instanceof StyledText || part?.__rawnodeStyledText === true) out.push(...part.nodes);
    else if (isTrustedAnsiLike(part)) out.push(trustedNode(part));
    else if (part != null && part !== false) out.push(textNode(part));
  }
  return out;
}

export class StyledText {
  constructor(nodes = []) {
    Object.defineProperty(this, '__rawnodeStyledText', { value: true, enumerable: false });
    this.nodes = Object.freeze(nodes.slice());
    Object.freeze(this);
  }

  static from(...parts) { return new StyledText(flattenParts(parts, [])); }
  static fragment(...parts) { return StyledText.from(...parts); }
  static text(value) { return new StyledText([textNode(value)]); }
  static trusted(value) { return new StyledText([trustedNode(value)]); }

  concat(...parts) { return new StyledText([...this.nodes, ...flattenParts(parts, [])]); }

  style(style, ...parts) {
    const children = parts.length ? StyledText.from(...parts) : this;
    return new StyledText([Object.freeze({ type: 'style', style, children: children.nodes })]);
  }

  role(name, ...parts) {
    const children = parts.length ? StyledText.from(...parts) : this;
    return new StyledText([Object.freeze({ type: 'style', style: String(name), children: children.nodes })]);
  }

  link(url, ...parts) {
    const children = parts.length ? StyledText.from(...parts) : this;
    return new StyledText([Object.freeze({ type: 'link', url: String(url ?? ''), children: children.nodes })]);
  }

  plain() {
    const visit = (nodes) => (nodes || []).map((node) => {
      if (node.type === 'text' || node.type === 'trusted') return stripAnsi(String(node.value ?? ''));
      return visit(node.children);
    }).join('');
    return visit(this.nodes);
  }

  toJSON() { return { type: 'StyledText', nodes: this.nodes }; }
  toString() { return this.plain(); }
  [Symbol.toPrimitive]() { return this.plain(); }
}

export function isStyledText(value) {
  return value instanceof StyledText || value?.__rawnodeStyledText === true;
}
export function fragment(...parts) { return StyledText.from(...parts); }
export default StyledText;
