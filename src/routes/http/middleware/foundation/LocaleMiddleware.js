'use strict';

import { requestHeader, setResponseHeader } from './support.js';

export class LocaleMiddleware {
  constructor(options = {}) {
    this.defaultLocale = String(options.defaultLocale || 'en');
    this.allowed = new Set((options.allowed || []).map((entry) => String(entry).toLowerCase()));
    this.header = String(options.header || 'x-locale').toLowerCase();
  }

  handle(request, response, next) {
    const supplied = requestHeader(request, this.header, null) || firstLanguage(requestHeader(request, 'accept-language', '')) || this.defaultLocale;
    let locale = normalizeLocale(supplied) || this.defaultLocale;
    if (this.allowed.size && !this.allowed.has(locale.toLowerCase())) locale = this.defaultLocale;
    request.locale = locale;
    request.context = request.context && typeof request.context === 'object' ? request.context : Object.create(null);
    request.context.locale = locale;
    setResponseHeader(response, 'content-language', locale);
    return next();
  }
}

function firstLanguage(value) {
  return String(value || '').split(',').map((entry) => entry.trim().split(';', 1)[0]).find(Boolean) || null;
}
function normalizeLocale(value) {
  const source = String(value || '').trim().replace('_', '-');
  return /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(source) ? source : null;
}

export default LocaleMiddleware;
