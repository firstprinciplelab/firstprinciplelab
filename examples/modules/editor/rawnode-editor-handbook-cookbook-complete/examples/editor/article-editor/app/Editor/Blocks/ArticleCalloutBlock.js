'use strict';

import { escapeAttr, escapeHtml } from '#editor';

const TONES = new Set(['info', 'success', 'warning', 'danger']);

export const ArticleCalloutBlock = Object.freeze({
  type: 'article.callout',
  version: 1,
  capabilities: Object.freeze({ selectable: true, draggable: true, text: true }),

  normalize(block, schema) {
    const tone = TONES.has(block?.data?.tone) ? block.data.tone : 'info';
    return {
      id: String(block?.id || schema.idGenerator.create('blk')),
      type: 'article.callout',
      data: schema.security.sanitizeObject({
        tone,
        title: String(block?.data?.title || '').slice(0, 160),
        text: String(block?.data?.text || '').slice(0, 10_000),
      }, {
        label: 'article.callout block data',
        maxBytes: schema.limits.maxBlockBytes,
      }),
    };
  },

  validate(block) {
    return block?.type === 'article.callout'
      && TONES.has(block?.data?.tone)
      && typeof block?.data?.title === 'string'
      && typeof block?.data?.text === 'string';
  },

  renderHtml(block) {
    const tone = TONES.has(block?.data?.tone) ? block.data.tone : 'info';
    return `<aside class="article-callout article-callout--${escapeAttr(tone)}" data-rn-block="${escapeAttr(block.id)}"><strong>${escapeHtml(block.data.title)}</strong><p>${escapeHtml(block.data.text)}</p></aside>`;
  },

  plainText(block) {
    return [block?.data?.title, block?.data?.text].filter(Boolean).join('\n');
  },

  markdown(block) {
    const title = String(block?.data?.title || 'Note');
    const body = String(block?.data?.text || '').split('\n').map((line) => `> ${line}`).join('\n');
    return `> **${title}**\n>\n${body}`;
  },
});

export default ArticleCalloutBlock;
