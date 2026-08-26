
'use strict';

import { TrustedHtml, isTrustedHtml } from './TrustedValues.js';
import { UrlPolicy } from './UrlPolicy.js';

const BLOCKED_TAGS = new Set(['SCRIPT', 'IFRAME', 'OBJECT', 'EMBED', 'BASE', 'META']);
const URL_ATTRS = new Set(['href', 'src', 'action', 'formaction', 'poster', 'xlink:href']);

export class DomSanitizer {
  constructor(options = {}) {
    this.urlPolicy = options.urlPolicy || new UrlPolicy(options.urls);
    this.allowStyles = options.allowStyles === true;
    this.allowCustomElements = options.allowCustomElements !== false;
    this.maxHtmlBytes = Number(options.maxHtmlBytes) || 2 * 1024 * 1024;
  }
  sanitize(input, options = {}) {
    if (isTrustedHtml(input) && options.revalidate !== true) return String(input);
    const html = String(input ?? '');
    if (html.length > this.maxHtmlBytes) throw new Error('HTML exceeds configured sanitizer limit.');
    if (typeof document === 'undefined') return html.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '').replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
    const template = document.createElement('template'); template.innerHTML = html;
    const walker = document.createTreeWalker(template.content, NodeFilter.SHOW_ELEMENT);
    const remove = [];
    while (walker.nextNode()) {
      const element = walker.currentNode;
      if (BLOCKED_TAGS.has(element.tagName)) { remove.push(element); continue; }
      if (!this.allowCustomElements && element.tagName.includes('-')) { remove.push(element); continue; }
      for (const attribute of [...element.attributes]) {
        const name = attribute.name.toLowerCase();
        if (name.startsWith('on') || name === 'srcdoc' || (!this.allowStyles && name === 'style')) { element.removeAttribute(attribute.name); continue; }
        if (URL_ATTRS.has(name)) {
          const safe = this.urlPolicy.sanitize(attribute.value, { base: document.baseURI, fallback: null });
          if (safe == null) element.removeAttribute(attribute.name); else element.setAttribute(attribute.name, safe);
        }
      }
    }
    for (const element of remove) element.remove();
    return template.innerHTML;
  }
  trusted(input, metadata = null) { return new TrustedHtml(this.sanitize(input), metadata); }
}
