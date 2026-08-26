'use strict';
import { escapeHtml, escapeAttr } from '#editor';
export default class CalloutBlock {
  static type = 'callout';
  register(schema) {
    schema.block(CalloutBlock.type, {
      version: 1,
      capabilities: ['selectable'],
      normalize(block) { return { id: String(block?.id || `blk-${Date.now()}`), type: CalloutBlock.type, data: block?.data || {}, children: Array.isArray(block?.children) ? block.children : [] }; },
      renderHtml(block) { const text = (block.children || []).map((leaf) => leaf?.text || '').join(''); return '<aside class="rn-editor-callout" data-block-id="' + escapeAttr(block.id) + '">' + escapeHtml(text || block?.data?.title || '') + '</aside>'; },
      plainText(block) { return (block.children || []).map((leaf) => leaf?.text || '').join(''); },
    });
  }
}
