'use strict';

const STYLED_TEXT = Symbol.for('rawnode.colors.styledText');
const TRUSTED_ANSI = Symbol.for('rawnode.colors.trustedAnsi');

function freezeNode(node) {
  if (node.styles) Object.freeze(node.styles);
  return Object.freeze(node);
}

function normalizeNodes(value) {
  if (value instanceof StyledText) return value.nodes.slice();
  if (value instanceof TrustedAnsi) return [freezeNode({ type: 'trusted-ansi', value: value.value, styles: [] })];
  if (Array.isArray(value)) return value.flatMap(normalizeNodes);
  return [freezeNode({ type: 'text', value: String(value ?? ''), styles: [] })];
}

export class TrustedAnsi {
  constructor(value, metadata = null) {
    this[TRUSTED_ANSI] = true;
    this.value = String(value ?? '');
    this.metadata = metadata && typeof metadata === 'object' ? Object.freeze({ ...metadata }) : null;
    Object.freeze(this);
  }

  toString() { return this.value; }
  [Symbol.toPrimitive]() { return this.value; }
}

export class StyledText {
  constructor(value = '', options = {}) {
    this[STYLED_TEXT] = true;
    this.nodes = Object.freeze(options.nodes ? options.nodes.map(freezeNode) : normalizeNodes(value));
    Object.freeze(this);
  }

  static from(value) {
    return value instanceof StyledText ? value : new StyledText(value);
  }

  append(...values) {
    return new StyledText('', { nodes: [...this.nodes, ...values.flatMap(normalizeNodes)] });
  }

  prepend(...values) {
    return new StyledText('', { nodes: [...values.flatMap(normalizeNodes), ...this.nodes] });
  }

  style(spec) {
    return new StyledText('', {
      nodes: this.nodes.map((node) => freezeNode({ ...node, styles: [...(node.styles || []), spec] })),
    });
  }

  role(name) {
    return this.style({ role: String(name) });
  }

  link(url, options = {}) {
    return new StyledText('', {
      nodes: this.nodes.map((node) => freezeNode({ ...node, link: String(url), linkOptions: { ...options } })),
    });
  }

  map(callback) {
    if (typeof callback !== 'function') return this;
    const nodes = [];
    for (let i = 0; i < this.nodes.length; i++) {
      const result = callback(this.nodes[i], i);
      nodes.push(...normalizeNodes(result));
    }
    return new StyledText('', { nodes });
  }

  get plain() {
    return this.nodes.map((node) => node.value).join('');
  }

  toJSON() {
    return { type: 'StyledText', nodes: this.nodes.map((node) => ({ ...node })) };
  }

  toString() { return this.plain; }
  [Symbol.toPrimitive]() { return this.plain; }
}

export function isStyledText(value) {
  return !!(value && value[STYLED_TEXT] === true);
}

export function isTrustedAnsi(value) {
  return !!(value && value[TRUSTED_ANSI] === true);
}

export { STYLED_TEXT, TRUSTED_ANSI };

export default StyledText;
