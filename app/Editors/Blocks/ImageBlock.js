'use strict';
import { escapeHtml, escapeAttr } from '#editor';
export default class ImageBlock {
  static type = 'image';
  register(schema) {
    schema.block(ImageBlock.type, {
      version: 1,
      capabilities: ['selectable'],
      normalize(block) { return { id: String(block?.id || `blk-${Date.now()}`), type: ImageBlock.type, data: block?.data || {}, children: Array.isArray(block?.children) ? block.children : [] }; },
      renderHtml(block) { const text = (block.children || []).map((leaf) => leaf?.text || '').join(''); return '<figure class="rn-editor-image" data-block-id="' + escapeAttr(block.id) + '">' + escapeHtml(text || block?.data?.title || '') + '</figure>'; },
      plainText(block) { return (block.children || []).map((leaf) => leaf?.text || '').join(''); },
    });
  }
}
