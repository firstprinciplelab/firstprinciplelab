'use strict';

import { readBody } from './read-body.js';
import { parseBytes, parseContentType, matchesType } from './support.js';

export function raw(options = {}) {
  const limitBytes = parseBytes(options.limitBytes ?? options.limit ?? 1_048_576);
  const type = options.type || '*/*';
  return async function rawMiddleware(req, _res, next) {
    const parsed = parseContentType(req.get?.('content-type') || req.headers?.['content-type']);
    if (!matchesType(parsed.type, type, req)) return next();
    try {
      req.body = await readBody(req, { ...options, limitBytes, signal: options.signal || req.signal });
      if (options.rawBody === true) req.rawBody = req.body;
      return next();
    } catch (error) { return next(error); }
  };
}
