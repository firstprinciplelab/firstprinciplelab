'use strict';

import { BadRequestException, PayloadTooLargeException } from '../exceptions/HttpException.js';

const HAS_BODY = Object.freeze({ POST: 1, PUT: 1, PATCH: 1, DELETE: 1 });

export class BodyParser {
  constructor(options = {}) {
    this.maxBytes = options.maxBytes ?? 1024 * 1024;
    this.timeoutMs = options.timeoutMs ?? 0;
    this.keepRawBody = options.keepRawBody === true;
    this.parsers = [];
  }

  use(matcher, parser) {
    if (typeof matcher !== 'function') matcher = contentTypeMatcher(matcher);
    if (typeof parser !== 'function') throw new Error('BodyParser.use(matcher, parser) requires a parser function');
    this.parsers.push({ matcher, parser });
    return this;
  }

  json(options = {}) {
    return this.use((type) => type === 'application/json' || type.endsWith('+json'), async (buffer, req) => {
      if (buffer.length === 0) return Object.create(null);
      try { return JSON.parse(buffer.toString(options.encoding || 'utf8')); }
      catch (error) { throw new BadRequestException('Invalid JSON body.', { cause: error }); }
    });
  }

  text(options = {}) {
    return this.use(options.type || 'text/*', async (buffer) => buffer.toString(options.encoding || 'utf8'));
  }

  raw(options = {}) {
    return this.use(options.type || 'application/octet-stream', async (buffer) => buffer);
  }

  urlencoded(options = {}) {
    return this.use(options.type || 'application/x-www-form-urlencoded', async (buffer) => parseUrlEncoded(buffer.toString(options.encoding || 'utf8'), options));
  }

  handle(req, _res, next) {
    if (!HAS_BODY[String(req.method || '').toUpperCase()]) return next();
    if (req.body !== undefined) return next();

    const contentType = parseContentType(req.headers?.['content-type']);
    const selected = this.parsers.find((entry) => entry.matcher(contentType));
    if (!selected) return next();

    const declaredLength = Number(req.headers?.['content-length']);
    if (Number.isFinite(declaredLength) && declaredLength > this.maxBytes) {
      return next(new PayloadTooLargeException(`Request body exceeds ${this.maxBytes} bytes.`));
    }

    this._read(req.raw || req)
      .then((buffer) => {
        if (this.keepRawBody) req.rawBody = buffer;
        return selected.parser(buffer, req, contentType);
      })
      .then((value) => { req.body = value; next(); })
      .catch((error) => next(error));
  }

  _read(rawReq) {
    return new Promise((resolve, reject) => {
      const chunks = [];
      let total = 0;
      let timer = null;

      const cleanup = () => {
        if (timer) clearTimeout(timer);
        rawReq.off?.('data', onData);
        rawReq.off?.('end', onEnd);
        rawReq.off?.('error', onError);
        rawReq.off?.('aborted', onAborted);
      };
      const fail = (error) => { cleanup(); reject(error); };
      const onError = (error) => fail(error);
      const onAborted = () => fail(new BadRequestException('Request body aborted.'));
      const onData = (chunk) => {
        total += chunk.length;
        if (total > this.maxBytes) {
          rawReq.pause?.();
          return fail(new PayloadTooLargeException(`Request body exceeds ${this.maxBytes} bytes.`));
        }
        chunks.push(chunk);
      };
      const onEnd = () => { cleanup(); resolve(Buffer.concat(chunks, total)); };

      if (this.timeoutMs > 0) timer = setTimeout(() => fail(new BadRequestException('Request body timed out.')), this.timeoutMs);
      rawReq.on?.('data', onData);
      rawReq.once?.('end', onEnd);
      rawReq.once?.('error', onError);
      rawReq.once?.('aborted', onAborted);
    });
  }
}

export function createBodyParser(options = {}) {
  const parser = new BodyParser(options);
  if (options.json !== false) parser.json(options.json || {});
  if (options.urlencoded !== false) parser.urlencoded(options.urlencoded || {});
  if (options.text) parser.text(typeof options.text === 'object' ? options.text : {});
  if (options.raw) parser.raw(typeof options.raw === 'object' ? options.raw : {});
  return parser;
}

function parseContentType(value) {
  return String(value || '').split(';', 1)[0].trim().toLowerCase();
}

function contentTypeMatcher(pattern) {
  if (typeof pattern === 'function') return pattern;
  const raw = String(pattern || '').toLowerCase();
  if (raw.endsWith('/*')) {
    const prefix = raw.slice(0, -1);
    return (type) => type.startsWith(prefix);
  }
  return (type) => type === raw;
}

function parseUrlEncoded(text, options = {}) {
  const out = Object.create(null);
  const maxKeys = options.maxKeys ?? 1000;
  const pairs = String(text || '').split('&');
  for (let i = 0; i < pairs.length && i < maxKeys; i++) {
    const part = pairs[i];
    if (!part) continue;
    const eq = part.indexOf('=');
    const key = decodeForm(eq === -1 ? part : part.slice(0, eq));
    if (!key || key === '__proto__' || key === 'prototype' || key === 'constructor') continue;
    const value = decodeForm(eq === -1 ? '' : part.slice(eq + 1));
    out[key] = value;
  }
  return out;
}

function decodeForm(value) {
  try { return decodeURIComponent(String(value).replace(/\+/g, ' ')); }
  catch { return String(value); }
}


