'use strict';

import querystring from 'node:querystring';
import { readBody } from './read-body.js';
import { parseBytes, parseContentType } from './support.js';
import { BadRequestError } from '../errors/index.js';

export function urlencoded(options = {}) {
  const limitBytes = parseBytes(options.limitBytes ?? options.limit ?? 1_048_576);
  const maxKeys = Math.max(0, Number(options.parameterLimit ?? options.maxKeys ?? 1_000));
  const maxValueBytes = parseBytes(options.maxValueBytes ?? limitBytes);

  return async function urlencodedMiddleware(req, _res, next) {
    const parsed = parseContentType(req.get?.('content-type') || req.headers?.['content-type']);
    if (parsed.type !== 'application/x-www-form-urlencoded') return next();
    try {
      const buffer = await readBody(req, { ...options, limitBytes, signal: options.signal || req.signal });
      if (options.rawBody === true) req.rawBody = buffer;
      const source = buffer.toString('utf8');
      if (maxKeys > 0 && source) {
        let parameters = 1;
        for (let i = 0; i < source.length; i++) if (source.charCodeAt(i) === 38) parameters++;
        if (parameters > maxKeys) throw new BadRequestError('Too many form parameters', { code: 'HTTP_FORM_PARAMETER_LIMIT', details: { maxKeys, received: parameters } });
      }
      const body = querystring.parse(source, '&', '=', { maxKeys: maxKeys || 0 });
      let count = 0;
      for (const [key, value] of Object.entries(body)) {
        count++;
        if (count > maxKeys && maxKeys > 0) throw new BadRequestError('Too many form parameters', { code: 'HTTP_FORM_PARAMETER_LIMIT' });
        const values = Array.isArray(value) ? value : [value];
        if (values.some((item) => Buffer.byteLength(String(item)) > maxValueBytes)) {
          throw new BadRequestError(`Form value for '${key}' is too large`, { code: 'HTTP_FORM_VALUE_LIMIT' });
        }
      }
      req.body = body;
      return next();
    } catch (error) { return next(error); }
  };
}
