'use strict';

import { readBody } from './read-body.js';
import { parseJsonAsync } from './JsonParsePool.js';
import { parseBytes, parseContentType, matchesType } from './support.js';
import { BadRequestError } from '../errors/index.js';

export function json(options = {}) {
  const limitBytes = parseBytes(options.limitBytes ?? options.limit ?? 1_048_576);
  const type = options.type || ['application/json', '+json'];
  const worker = normalizeWorker(options.worker || options.nonBlocking || false);

  return async function jsonMiddleware(req, res, next) {
    const parsedType = parseContentType(req.get?.('content-type') || req.headers?.['content-type']);
    if (!matchesType(parsedType.type, type, req)) return next();

    try {
      const buffer = await readBody(req, {
        ...options,
        limitBytes,
        compressedLimitBytes: options.compressedLimitBytes,
        signal: options.signal || req.signal,
      });
      if (options.rawBody === true) req.rawBody = buffer;
      if (typeof options.verify === 'function') await options.verify(req, res, buffer, parsedType.parameters.charset || 'utf-8');

      let value = null;
      if (buffer.length) {
        try {
          const shouldOffload = worker.enabled && !options.reviver && buffer.length >= worker.thresholdBytes;
          value = shouldOffload
            ? await parseJsonAsync(buffer, { pool: worker.pool })
            : JSON.parse(buffer.toString('utf8'), options.reviver);
        } catch (error) {
          throw new BadRequestError('Invalid JSON payload', {
            code: 'HTTP_INVALID_JSON',
            details: options.exposeSyntax === true ? { message: error.message } : null,
            cause: error,
          });
        }
      }
      if (options.strict === true && value !== null && (typeof value !== 'object')) {
        throw new BadRequestError('JSON payload must be an object or array', { code: 'HTTP_JSON_STRICT' });
      }
      req.body = value;
      return next();
    } catch (error) {
      return next(error);
    }
  };
}

function normalizeWorker(value) {
  if (value === true) return { enabled: true, thresholdBytes: 64 * 1024, pool: {} };
  if (!value || value === false) return { enabled: false, thresholdBytes: Infinity, pool: {} };
  return {
    enabled: value.enabled !== false,
    thresholdBytes: parseBytes(value.thresholdBytes ?? 64 * 1024),
    pool: value.pool || value,
  };
}
