'use strict';

import { captureEditorSelection, restoreEditorSelection } from './SelectionPreserver.js';

export class KeyedRenderer {
  constructor(options = {}) {
    this.shadowRoot = options.shadowRoot;
    this.canvas = options.canvas;
    this.createBlock = options.createBlock;
    this.updateBlock = options.updateBlock;
    this.removeBlock = options.removeBlock || ((element) => element.remove());
    this.afterPatch = options.afterPatch || null;
    this.nodes = new Map();
  }

  setCanvas(canvas) {
    this.canvas = canvas;
    this.nodes.clear();
    for (const element of canvas?.querySelectorAll?.('[data-block-id]') || []) {
      this.nodes.set(String(element.dataset.blockId), element);
    }
    return this;
  }

  patch(document, context = {}) {
    if (!this.canvas || !document) return;
    const selection = context.preserveSelection === false ? null : captureEditorSelection(this.shadowRoot);
    const expected = new Set();
    const blocks = Array.isArray(document.blocks) ? document.blocks : [];

    for (let index = 0; index < blocks.length; index++) {
      const block = blocks[index];
      const id = String(block.id || '');
      if (!id) continue;
      expected.add(id);

      let element = this.nodes.get(id);
      const replace = element && String(element.dataset.type || '') !== String(block.type || 'paragraph');
      if (!element || replace) {
        const next = this.createBlock(block, index, context);
        if (replace) {
          element.replaceWith(next);
          this.nodes.delete(id);
        }
        element = next;
        this.nodes.set(id, element);
      }

      this.updateBlock(element, block, index, {
        ...context,
        active: selection?.blockId === id,
      });

      const currentAtIndex = this.canvas.children[index];
      if (currentAtIndex !== element) this.canvas.insertBefore(element, currentAtIndex || null);
    }

    for (const [id, element] of this.nodes) {
      if (expected.has(id)) continue;
      this.nodes.delete(id);
      this.removeBlock(element, id, context);
    }

    if (selection) restoreEditorSelection(this.shadowRoot, selection);
    this.afterPatch?.(document, context);
  }

  clear() {
    for (const element of this.nodes.values()) this.removeBlock(element);
    this.nodes.clear();
  }
}
