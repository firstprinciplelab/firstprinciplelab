'use strict';
import { parseBytes } from '../support/duration.js';
import { BadRequestError, PayloadTooLargeError, UriTooLongError, RequestHeaderFieldsTooLargeError } from '../errors/HttpError.js';

export function requestLimits(options = {}) {
  const maxUrlBytes = parseBytes(options.maxUrlBytes ?? '16kb', 16 * 1024);
  const maxHeaderBytes = parseBytes(options.maxHeaderBytes ?? '64kb', 64 * 1024);
  const maxHeaders = Math.max(1, Number(options.maxHeaders || 100));
  const maxContentLength = parseBytes(options.maxContentLength ?? options.maxBodyBytes ?? 0, 0);
  const maxPathSegments = Math.max(1, Number(options.maxPathSegments || 1024));

  return function requestLimitsMiddleware(req, _res, next) {
    const url = String(req.url || '/');
    if (Buffer.byteLength(url) > maxUrlBytes) return next(new UriTooLongError('Request target is too long', { code: 'URI_TOO_LONG' }));
    if (url.split('/').length - 1 > maxPathSegments) return next(new BadRequestError('Request path has too many segments', { code: 'PATH_SEGMENT_LIMIT' }));
    const rawHeaders = req.rawHeaders || [];
    if (rawHeaders.length / 2 > maxHeaders) return next(new RequestHeaderFieldsTooLargeError('Too many request headers', { code: 'HEADER_COUNT_LIMIT' }));
    let bytes = 0;
    for (const value of rawHeaders) bytes += Buffer.byteLength(String(value));
    if (bytes > maxHeaderBytes) return next(new RequestHeaderFieldsTooLargeError('Request headers are too large', { code: 'HEADER_BYTES_LIMIT' }));
    if (maxContentLength > 0 && req.headers?.['content-length'] != null) {
      const length = Number(req.headers['content-length']);
      if (Number.isFinite(length) && length > maxContentLength) return next(new PayloadTooLargeError('Request body is too large', { details: { limit: maxContentLength, received: length } }));
    }
    return next();
  };
}
