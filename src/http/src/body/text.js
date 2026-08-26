'use strict';

import { readBody } from './read-body.js';
import { parseBytes, parseContentType, matchesType, safeCharset } from './support.js';
import { UnsupportedMediaTypeError } from '../errors/index.js';

export function text(options = {}) {
  const limitBytes = parseBytes(options.limitBytes ?? options.limit ?? 1_048_576);
  const type = options.type || 'text/*';
  return async function textMiddleware(req, _res, next) {
    const parsed = parseContentType(req.get?.('content-type') || req.headers?.['content-type']);
    if (!matchesType(parsed.type, type, req)) return next();
    try {
      const charset = safeCharset(parsed.parameters.charset || options.defaultCharset || 'utf8');
      if (!charset) throw new UnsupportedMediaTypeError(`Unsupported text charset '${parsed.parameters.charset}'`, { code: 'HTTP_UNSUPPORTED_CHARSET' });
      const buffer = await readBody(req, { ...options, limitBytes, signal: options.signal || req.signal });
      if (options.rawBody === true) req.rawBody = buffer;
      req.body = buffer.toString(charset);
      return next();
    } catch (error) { return next(error); }
  };
}
