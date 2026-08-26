'use strict';

import { readBody } from './read-body.js';
import { parseBytes, parseContentType, matchesType } from './support.js';
import { BadRequestError, PayloadTooLargeError } from '../errors/index.js';

export function ndjson(options = {}) {
  const limitBytes = parseBytes(options.limitBytes ?? options.limit ?? 8 * 1024 * 1024);
  const maxRecords = Math.max(1, Number(options.maxRecords || 10_000));
  const maxLineBytes = parseBytes(options.maxLineBytes ?? 1_048_576);
  const type = options.type || ['application/x-ndjson', 'application/ndjson'];

  return async function ndjsonMiddleware(req, _res, next) {
    const parsed = parseContentType(req.get?.('content-type') || req.headers?.['content-type']);
    if (!matchesType(parsed.type, type, req)) return next();
    try {
      const buffer = await readBody(req, { ...options, limitBytes, signal: options.signal || req.signal });
      const records = [];
      let start = 0;
      let line = 0;
      for (let i = 0; i <= buffer.length; i++) {
        if (i !== buffer.length && buffer[i] !== 10) continue;
        let end = i;
        if (end > start && buffer[end - 1] === 13) end--;
        if (end - start > maxLineBytes) throw new PayloadTooLargeError('NDJSON line is too large', { code: 'HTTP_NDJSON_LINE_LIMIT' });
        const raw = buffer.subarray(start, end).toString('utf8').trim();
        start = i + 1;
        if (!raw) continue;
        line++;
        if (line > maxRecords) throw new PayloadTooLargeError('Too many NDJSON records', { code: 'HTTP_NDJSON_RECORD_LIMIT' });
        let value;
        try { value = JSON.parse(raw); }
        catch (error) { throw new BadRequestError(`Invalid NDJSON record at line ${line}`, { code: 'HTTP_INVALID_NDJSON', details: { line }, cause: error }); }
        if (typeof options.onRecord === 'function') await options.onRecord(value, line - 1, req);
        else records.push(value);
      }
      req.body = typeof options.onRecord === 'function' ? undefined : records;
      return next();
    } catch (error) { return next(error); }
  };
}
