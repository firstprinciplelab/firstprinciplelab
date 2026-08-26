'use strict';

import { createDefaultEditorSchema, getEditorChildrenText } from '../core/Schema.js';
import { normalizeEditorDocument } from '../core/Document.js';

function inline(children) {
  return (Array.isArray(children) ? children : []).map((leaf) => {
    let text = String(leaf?.text || '').replace(/([\\`*_{}\[\]()#+.!|>-])/g, '\\$1');
    if (leaf?.code) text = `\`${text.replace(/`/g, '\\`')}\``;
    if (leaf?.bold) text = `**${text}**`;
    if (leaf?.italic) text = `*${text}*`;
    if (leaf?.href) text = `[${text}](${String(leaf.href).replace(/\)/g, '\\)')})`;
    return text;
  }).join('');
}

export class MarkdownRenderer {
  constructor(options = {}) {
    this.schema = options.schema || createDefaultEditorSchema();
  }

  render(document) {
    const doc = normalizeEditorDocument(document, this.schema);
    return doc.blocks.map((block) => {
      if (block.type === 'heading') return `${'#'.repeat(Math.max(1, Math.min(6, Number(block.level || 2))))} ${inline(block.children)}`;
      if (block.type === 'quote') return getEditorChildrenText(block.children).split('\n').map((line) => `> ${line}`).join('\n');
      if (block.type === 'code') return `\`\`\`${block.attrs?.lang || ''}\n${block.code || ''}\n\`\`\``;
      if (block.type === 'image') return `![${block.alt || ''}](${block.src || ''})${getEditorChildrenText(block.caption) ? `\n\n${inline(block.caption)}` : ''}`;
      if (block.__unknown) return `<!-- unsupported editor block: ${block.type} -->`;
      return inline(block.children);
    }).join('\n\n');
  }
}
