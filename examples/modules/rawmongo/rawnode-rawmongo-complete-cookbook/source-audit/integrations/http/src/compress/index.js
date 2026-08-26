'use strict';

import zlib from 'node:zlib';
import { Writable } from 'node:stream';
import mime from '../mime/index.js';
import { parseWeightedTokens, tokenQuality } from '../http/negotiation.js';
import { NotAcceptableError } from '../errors/index.js';
import { appendVary } from '../http/response.js';

export function parseAcceptEncoding(header) {
  return parseWeightedTokens(header);
}

/**
 * Select the best supported coding from an Accept-Encoding header.
 * This function intentionally considers only the offered codings. The middleware
 * separately compares the result with identity so the helper remains useful for
 * precompressed asset selection and other coding-only decisions.
 */
export function pickEncoding(header, supported = ['br', 'gzip']) {
  const parsed = parseAcceptEncoding(header);
  if (!parsed.length) return null;
  let best = null;
  for (let offeredOrder = 0; offeredOrder < supported.length; offeredOrder++) {
    const encoding = String(supported[offeredOrder]).toLowerCase();
    let match = parsed.find((item) => item.token === encoding);
    if (!match) match = parsed.find((item) => item.token === '*');
    if (!match || match.q <= 0) continue;
    if (!best || match.q > best.q || (match.q === best.q && offeredOrder < best.offeredOrder)) {
      best = { encoding, q: match.q, offeredOrder };
    }
  }
  return best?.encoding || null;
}

export function negotiateContentEncoding(header, supported = ['br', 'gzip']) {
  const parsed = parseAcceptEncoding(header);
  if (!parsed.length) return { encoding: null, acceptable: true, identityQuality: 1, encodingQuality: 0 };

  const encoding = pickEncoding(header, supported);
  const identityQuality = tokenQuality(header, 'identity');
  const encodingQuality = encoding ? tokenQuality(header, encoding) : 0;

  // A client may explicitly prefer identity over a lower-q compressed form.
  if (identityQuality > encodingQuality) {
    return { encoding: null, acceptable: identityQuality > 0, identityQuality, encodingQuality };
  }
  if (encoding && encodingQuality > 0) {
    return { encoding, acceptable: true, identityQuality, encodingQuality };
  }
  return { encoding: null, acceptable: identityQuality > 0, identityQuality, encodingQuality };
}

export function compress(options = {}) {
  const minBytes = normalizeFiniteNonNegative(options.minBytes ?? options.threshold ?? 1_024, 1_024);
  const supported = normalizeEncodings(options.encodings || ['br', 'gzip']);
  const maxProbeBytes = Math.max(1, normalizeFiniteNonNegative(options.maxProbeBytes ?? 64 * 1024, 64 * 1024));
  const probeBytes = minBytes === 0 ? 0 : Math.max(1, Math.min(minBytes, maxProbeBytes));

  return function compressMiddleware(req, res, next) {
    const method = String(req.method || 'GET').toUpperCase();
    if (method === 'HEAD') return next();

    const acceptEncoding = req.get?.('accept-encoding') || req.headers?.['accept-encoding'] || '';
    const negotiation = negotiateContentEncoding(acceptEncoding, supported);
    const selected = negotiation.encoding;
    if (!selected) {
      if (!negotiation.acceptable) {
        return next(new NotAcceptableError('No acceptable content encoding is available', {
          code: 'HTTP_ENCODING_NOT_ACCEPTABLE',
        }));
      }
      return next();
    }

    const originalWrite = res.write;
    const originalEnd = res.end;
    const originalWriteHead = res.writeHead;
    const originalFlushHeaders = res.flushHeaders;

    let decided = false;
    let enabled = false;
    let compressor = null;
    let sink = null;
    let inputBytes = 0;
    let outputBytes = 0;
    let pendingBytes = 0;
    let pending = [];
    let responseFinished = false;
    let prematurelyClosed = false;

    const decide = (headersObject = null, knownBodyBytes = null) => {
      if (decided) return enabled;
      decided = true;

      const status = res.statusCode || 200;
      if ((status >= 100 && status < 200) || status === 204 || status === 205 || status === 304) return false;

      const existingEncoding = readHeader(res, headersObject, 'Content-Encoding');
      if (existingEncoding && String(existingEncoding).toLowerCase() !== 'identity') return false;
      if (readHeader(res, headersObject, 'Content-Range')) return false;

      const cacheControl = readHeader(res, headersObject, 'Cache-Control');
      if (hasDirective(cacheControl, 'no-transform')) return false;

      const contentType = baseType(readHeader(res, headersObject, 'Content-Type'));
      if (!contentType || contentType === 'text/event-stream' || !mime.isCompressible(contentType)) return false;

      const contentLength = readHeader(res, headersObject, 'Content-Length');
      const size = knownBodyBytes ?? (contentLength == null ? null : Number(contentLength));
      if (Number.isFinite(size) && size < minBytes) return false;

      if (typeof options.filter === 'function' && options.filter(req, res, { encoding: selected, contentType, size }) === false) return false;

      enabled = true;
      res.setHeader('Vary', appendVary(res.getHeader('Vary'), 'Accept-Encoding'));
      res.setHeader('Content-Encoding', selected);
      res.removeHeader('Content-Length');
      const etag = res.getHeader('ETag');
      if (etag && options.weakenEtag !== false && !String(etag).startsWith('W/')) res.setHeader('ETag', `W/${etag}`);

      compressor = createCompressor(selected, options);
      sink = new Writable({
        write(chunk, _encoding, callback) {
          outputBytes += chunk.length;
          try {
            if (originalWrite.call(res, chunk)) callback();
            else res.once('drain', callback);
          } catch (error) {
            callback(error);
          }
        },
        final(callback) {
          try { originalEnd.call(res, callback); }
          catch (error) { callback(error); }
        },
      });

      const fail = (error) => {
        if (!res.destroyed) {
          try { res.destroy(error); } catch {}
        }
      };
      compressor.once('error', fail);
      sink.once('error', fail);
      compressor.pipe(sink);
      return true;
    };

    const flushPending = () => {
      if (!pending.length) return true;
      const entries = pending;
      pending = [];
      pendingBytes = 0;
      let writable = true;
      for (const entry of entries) {
        const target = enabled ? compressor : res;
        const write = enabled ? compressor.write : originalWrite;
        try {
          if (write.call(target, entry.chunk, entry.encoding, entry.callback) === false) writable = false;
        } catch (error) {
          entry.callback?.(error);
          throw error;
        }
      }
      return writable;
    };

    const forceDecisionAndFlush = (headersObject = null, knownBytes = null) => {
      decide(headersObject, knownBytes);
      return flushPending();
    };

    res.writeHead = function patchedWriteHead(statusCode, reasonPhrase, headers) {
      let headerObject = headers;
      if (reasonPhrase && typeof reasonPhrase === 'object') headerObject = reasonPhrase;
      if (typeof statusCode === 'number') res.statusCode = statusCode;

      // writeHead commits headers, so an unknown-length stream can no longer wait
      // for the threshold. Use the known pending size only once it crossed it;
      // otherwise treat it as an unknown stream and enable when eligible.
      const known = pendingBytes >= minBytes ? pendingBytes : null;
      decide(headerObject, known);
      if (enabled && headerObject && typeof headerObject === 'object') {
        removeHeaderKey(headerObject, 'Content-Length');
        setHeaderKey(headerObject, 'Content-Encoding', selected);
        setHeaderKey(headerObject, 'Vary', res.getHeader('Vary'));
        const etag = res.getHeader('ETag');
        if (etag) setHeaderKey(headerObject, 'ETag', etag);
      }
      const result = originalWriteHead.apply(this, arguments);
      flushPending();
      return result;
    };

    if (typeof originalFlushHeaders === 'function') {
      res.flushHeaders = function patchedFlushHeaders() {
        const known = pendingBytes >= minBytes ? pendingBytes : null;
        decide(null, known);
        const result = originalFlushHeaders.call(this);
        flushPending();
        return result;
      };
    }

    res.write = function patchedWrite(chunk, encoding, callback) {
      const args = normalizeWriteArgs(chunk, encoding, callback);
      inputBytes += args.bytes;

      if (decided) {
        return enabled
          ? compressor.write(args.chunk, args.encoding, args.callback)
          : originalWrite.call(this, args.chunk, args.encoding, args.callback);
      }

      if (probeBytes === 0) {
        decide(null, inputBytes);
        return enabled
          ? compressor.write(args.chunk, args.encoding, args.callback)
          : originalWrite.call(this, args.chunk, args.encoding, args.callback);
      }

      pending.push(args);
      pendingBytes += args.bytes;

      if (pendingBytes >= minBytes) {
        decide(null, pendingBytes);
        return flushPending();
      }

      // Bound the probe even when users configure a very large threshold. Once
      // the bounded probe is full, this is treated as a stream of unknown final
      // size and compression begins without retaining more data in memory.
      if (pendingBytes >= probeBytes) {
        decide(null, null);
        return flushPending();
      }

      // Delayed writes are below the bounded probe. Returning true avoids a
      // synthetic drain wait while preserving callback delivery on actual flush.
      return true;
    };

    res.end = function patchedEnd(chunk, encoding, callback) {
      const args = normalizeEndArgs(chunk, encoding, callback);
      inputBytes += args.bytes;

      if (!decided) {
        const total = pendingBytes + args.bytes;
        decide(null, total);
      }

      flushPending();
      if (enabled) return compressor.end(args.chunk, args.encoding, args.callback);
      return originalEnd.call(this, args.chunk, args.encoding, args.callback);
    };

    res.flush = function flushCompression(kind = zlib.constants.Z_SYNC_FLUSH) {
      if (!decided) forceDecisionAndFlush(null, pendingBytes >= minBytes ? pendingBytes : null);
      compressor?.flush?.(kind);
      return this;
    };

    res.once('close', () => {
      if (!responseFinished) {
        prematurelyClosed = true;
        compressor?.destroy?.();
        sink?.destroy?.();
        for (const entry of pending) entry.callback?.(Object.assign(new Error('Response closed before buffered compression data was written'), { code: 'HTTP_COMPRESSION_CLOSED' }));
        pending = [];
        pendingBytes = 0;
      }
    });

    res.once('finish', () => {
      responseFinished = true;
      if (!enabled) return;

      const metric = {
        encoding: selected,
        inputBytes,
        outputBytes,
        savedBytes: Math.max(0, inputBytes - outputBytes),
        prematurelyClosed,
        req,
        res,
      };

      try { req.app?._metrics?.recordCompression?.(inputBytes, outputBytes); } catch {}
      if (typeof options.onMetric === 'function') {
        try { options.onMetric(metric); } catch {}
      }
    });

    return next();
  };
}

function createCompressor(encoding, options) {
  if (encoding === 'br') return zlib.createBrotliCompress(options.brotli || options.zlib || {});
  if (encoding === 'deflate') return zlib.createDeflate(options.deflate || options.zlib || {});
  return zlib.createGzip(options.gzip || options.zlib || {});
}

function normalizeEncodings(value) {
  const allowed = new Set(['br', 'gzip', 'deflate']);
  const output = [];
  for (const item of Array.isArray(value) ? value : [value]) {
    const encoding = String(item || '').trim().toLowerCase();
    if (allowed.has(encoding) && !output.includes(encoding)) output.push(encoding);
  }
  return output.length ? output : ['br', 'gzip'];
}

function normalizeFiniteNonNegative(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : fallback;
}

function normalizeWriteArgs(chunk, encoding, callback) {
  let enc = encoding;
  let cb = callback;
  if (typeof enc === 'function') { cb = enc; enc = undefined; }
  return { chunk, encoding: enc, callback: typeof cb === 'function' ? cb : undefined, bytes: byteLength(chunk, enc) };
}

function normalizeEndArgs(chunk, encoding, callback) {
  let value = chunk;
  let enc = encoding;
  let cb = callback;
  if (typeof value === 'function') {
    cb = value;
    value = undefined;
    enc = undefined;
  } else if (typeof enc === 'function') {
    cb = enc;
    enc = undefined;
  }
  return { chunk: value, encoding: enc, callback: typeof cb === 'function' ? cb : undefined, bytes: byteLength(value, enc) };
}

function baseType(value) {
  const raw = String(value || '');
  const index = raw.indexOf(';');
  return (index === -1 ? raw : raw.slice(0, index)).trim().toLowerCase();
}

function readHeader(res, object, name) {
  const direct = res.getHeader(name);
  if (direct != null) return direct;
  if (!object || typeof object !== 'object') return null;
  const lower = name.toLowerCase();
  for (const [key, value] of Object.entries(object)) if (key.toLowerCase() === lower) return value;
  return null;
}

function hasDirective(value, directive) {
  if (!value) return false;
  const target = String(directive).toLowerCase();
  return String(value).split(',').some((item) => item.trim().split('=')[0].toLowerCase() === target);
}

function removeHeaderKey(object, name) {
  const lower = name.toLowerCase();
  for (const key of Object.keys(object)) if (key.toLowerCase() === lower) delete object[key];
}

function setHeaderKey(object, name, value) {
  removeHeaderKey(object, name);
  object[name] = value;
}

function byteLength(value, encoding) {
  if (value == null) return 0;
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return value.byteLength;
  return Buffer.byteLength(String(value), typeof encoding === 'string' ? encoding : undefined);
}
