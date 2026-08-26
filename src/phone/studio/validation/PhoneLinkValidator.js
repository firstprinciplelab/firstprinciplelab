'use strict';

export class PhoneLinkValidator {
  constructor(options = {}) {
    this.allowedProtocols = new Set(options.allowedProtocols || ['http:', 'https:', 'tel:']);
    this.requireHttps = options.requireHttps === true;
    this.maxLinks = Number.isSafeInteger(options.maxLinks) ? options.maxLinks : 10;
  }
  validate(text, options = {}) { return this.inspect(text, options); }

  inspect(text, options = {}) {
    const links = Array.from(String(text || '').matchAll(/\b(?:https?:\/\/|tel:)[^\s<>]+/gi), (match) => match[0].replace(/[),.;!?]+$/g, ''));
    const errors = [];
    const warnings = [];
    const maxLinks = Number.isSafeInteger(options.maxLinks) ? options.maxLinks : this.maxLinks;
    const requireHttps = options.requireHttps === true || this.requireHttps;
    const allowedProtocols = new Set(options.allowedProtocols || this.allowedProtocols);
    if (links.length > maxLinks) errors.push({ code: 'PHONE_TOO_MANY_LINKS', message: `Message contains ${links.length} links; maximum is ${maxLinks}.` });
    for (const value of links) {
      try {
        const url = new URL(value);
        if (!allowedProtocols.has(url.protocol)) errors.push({ code: 'PHONE_LINK_PROTOCOL_DENIED', link: value });
        if (requireHttps && url.protocol === 'http:') warnings.push({ code: 'PHONE_LINK_INSECURE', link: value });
      } catch { errors.push({ code: 'PHONE_LINK_INVALID', link: value }); }
    }
    return { ok: errors.length === 0, links, errors, warnings };
  }
}
export default PhoneLinkValidator;
