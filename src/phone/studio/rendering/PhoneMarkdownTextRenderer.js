'use strict';

import { normalizeText } from '../support/index.js';

export class PhoneMarkdownTextRenderer {
  constructor(options = {}) {
    this.linkStyle = options.linkStyle || 'inline';
    this.preserveHeadings = options.preserveHeadings !== false;
    this.bullet = options.bullet || '•';
  }

  render(markdown, options = {}) {
    let text = String(markdown ?? '');
    text = stripFrontMatter(text);
    text = text.replace(/```[^\n]*\n([\s\S]*?)```/g, (_match, body) => body.trim());
    text = text.replace(/`([^`]+)`/g, '$1');
    text = text.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_match, alt, url) => alt ? `${alt}: ${url}` : url);
    text = text.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_match, label, url) => {
      if ((options.linkStyle || this.linkStyle) === 'label' || label === url) return label;
      return `${label}: ${url}`;
    });
    text = text.replace(/^\s{0,3}#{1,6}\s+(.+)$/gm, (_match, heading) => this.preserveHeadings ? `${heading.trim()}\n` : heading.trim());
    text = text.replace(/^\s*>\s?/gm, '');
    text = text.replace(/^\s*[-+*]\s+/gm, `${options.bullet || this.bullet} `);
    text = text.replace(/^\s*\d+[.)]\s+/gm, (match) => match.trimStart());
    text = text.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/__([^_]+)__/g, '$1');
    text = text.replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, '$1').replace(/(?<!_)_([^_\n]+)_(?!_)/g, '$1');
    text = text.replace(/~~([^~]+)~~/g, '$1');
    text = text.replace(/^\s*[-*_]{3,}\s*$/gm, '');
    text = text.replace(/<br\s*\/?>/gi, '\n');
    text = text.replace(/<[^>]+>/g, '');
    text = decodeEntities(text);
    return normalizeText(text, { unicodeForm: options.unicodeForm || 'NFC' });
  }
}

function stripFrontMatter(source) {
  if (!source.startsWith('---\n') && !source.startsWith('---\r\n')) return source;
  const normalized = source.replace(/\r\n/g, '\n');
  const end = normalized.indexOf('\n---\n', 4);
  return end === -1 ? source : normalized.slice(end + 5);
}
function decodeEntities(value) {
  return String(value)
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_match, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_match, code) => String.fromCodePoint(Number.parseInt(code, 16)));
}

export default PhoneMarkdownTextRenderer;
