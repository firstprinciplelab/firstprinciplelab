'use strict';
import { escapeHtml, escapeAttr } from '#editor';
export default class DividerBlock {
  static type = 'divider';
  register(schema) {
    schema.block(DividerBlock.type, {
      version: 1,
      capabilities: ['selectable'],
      normalize(block) { return { id: String(block?.id || `blk-${Date.now()}`), type: DividerBlock.type, data: block?.data || {}, children: Array.isArray(block?.children) ? block.children : [] }; },
      renderHtml(block) { const text = (block.children || []).map((leaf) => leaf?.text || '').join(''); return '<hr class="rn-editor-divider" data-block-id="' + escapeAttr(block.id) + '">' + escapeHtml(text || block?.data?.title || '') + '</hr>'; },
      plainText(block) { return (block.children || []).map((leaf) => leaf?.text || '').join(''); },
    });
  }
}
