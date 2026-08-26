'use strict';

import { requestHeader, requestMethod, sendJson, setResponseHeader } from './support.js';

export class AcceptJsonMiddleware {
  handle(request, response, next) {
    const accept = String(requestHeader(request, 'accept', '*/*') || '*/*').toLowerCase();
    if (accept.includes('*/*') || accept.includes('application/json') || accept.includes('+json')) {
      setResponseHeader(response, 'vary', appendVary(response, 'accept'));
      return next();
    }
    return sendJson(response, 406, { error: 'Not Acceptable', code: 'JSON_ACCEPT_REQUIRED', message: 'This route produces JSON.' });
  }
}

export class RequireJsonMiddleware {
  constructor(options = {}) {
    this.methods = new Set((options.methods || ['POST', 'PUT', 'PATCH']).map((entry) => String(entry).toUpperCase()));
  }

  handle(request, response, next) {
    if (!this.methods.has(requestMethod(request))) return next();
    const type = String(requestHeader(request, 'content-type', '') || '').toLowerCase().split(';', 1)[0].trim();
    if (type === 'application/json' || type.endsWith('+json')) return next();
    return sendJson(response, 415, { error: 'Unsupported Media Type', code: 'JSON_CONTENT_TYPE_REQUIRED', message: 'The Content-Type must be application/json.' });
  }
}

function appendVary(response, value) {
  const raw = response?.raw || response;
  const current = String(raw?.getHeader?.('vary') || '').split(',').map((entry) => entry.trim()).filter(Boolean);
  if (!current.some((entry) => entry.toLowerCase() === value.toLowerCase())) current.push(value);
  return current.join(', ');
}
