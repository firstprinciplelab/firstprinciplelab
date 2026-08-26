'use strict';

import { canonicalId, deepFreeze, sha256, stringList } from './support.js';

export const STYLE_IR_NODE_KINDS = Object.freeze([
  'sheet', 'at-rule', 'rule', 'declaration', 'token-reference', 'owner', 'recipe', 'theme', 'unknown',
]);

export class StyleIRNode {
  constructor(input = {}) {
    const kind = String(input.kind || 'unknown');
    if (!STYLE_IR_NODE_KINDS.includes(kind)) throw Object.assign(new TypeError(`Unsupported Style IR node kind '${kind}'.`), { code: 'CSS_STYLE_IR_KIND_INVALID' });
    this.kind = kind;
    this.sheetId = input.sheetId == null ? null : String(input.sheetId);
    this.parentId = input.parentId == null ? null : String(input.parentId);
    this.selector = input.selector == null ? null : String(input.selector);
    this.property = input.property == null ? null : String(input.property);
    this.value = input.value == null ? null : String(input.value);
    this.important = input.important === true;
    this.prelude = input.prelude == null ? null : String(input.prelude);
    this.order = Number.isSafeInteger(Number(input.order)) ? Number(input.order) : 0;
    this.start = Number.isSafeInteger(Number(input.start)) ? Number(input.start) : null;
    this.end = Number.isSafeInteger(Number(input.end)) ? Number(input.end) : null;
    this.dependencies = stringList(input.dependencies);
    this.metadata = deepFreeze({ ...(input.metadata || {}) });
    const semantic = {
      kind: this.kind,
      sheetId: this.sheetId,
      parentId: this.parentId,
      selector: this.selector,
      property: this.property,
      occurrence: input.occurrence || 0,
      prelude: this.prelude,
      metadataIdentity: input.metadataIdentity || null,
    };
    this.id = String(input.id || canonicalId(`style-${kind}`, semantic.sheetId, semantic.parentId, semantic.selector, semantic.property, semantic.occurrence, semantic.prelude, semantic.metadataIdentity));
    this.hash = String(input.hash || sha256({
      id: this.id,
      kind: this.kind,
      selector: this.selector,
      property: this.property,
      value: this.value,
      important: this.important,
      prelude: this.prelude,
      dependencies: this.dependencies,
      metadata: this.metadata,
    }));
    Object.freeze(this);
  }

  equals(other) { return other instanceof StyleIRNode && other.id === this.id && other.hash === this.hash; }
  toJSON() { return { ...this, dependencies: [...this.dependencies], metadata: { ...this.metadata } }; }
}

export default StyleIRNode;
