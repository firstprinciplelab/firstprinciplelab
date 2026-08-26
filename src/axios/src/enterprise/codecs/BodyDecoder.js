'use strict';

import { createGunzip, createInflate, createBrotliDecompress } from 'node:zlib';
import { Transform, pipeline as callbackPipeline } from 'node:stream';
import { promisify } from 'node:util';
import { createWriteStream } from 'node:fs';
import { HeaderBag } from '../support/headers.js';
import { HttpBodyLimitError, HttpParseError } from '../errors/index.js';

const pipeline = promisify(callbackPipeline);

export async function decodeResponseBody(raw, request, options = {}) {
  const headers = raw.headers instanceof HeaderBag ? raw.headers : new HeaderBag(raw.headers);
  const responseType = resolveResponseType(request.responseType || options.responseType || 'auto', headers.get('content-type'), raw.status, request.method);
  const encoding = String(headers.get('content-encoding', '')).trim().toLowerCase();
  const maximumRaw = Math.max(0, Number(options.maxResponseBytes) || 16 * 1024 * 1024);
  const maximumDecoded = Math.max(0, Number(options.maxDecompressedBytes) || 64 * 1024 * 1024);
  const maximumRatio = Math.max(1, Number(options.maxCompressionRatio) || 100);

  const rawCounter = new ByteLimitTransform(maximumRaw, 'HTTP response body', 'HTTP_RESPONSE_BODY_TOO_LARGE');
  let stream = pipeWithErrors(raw.stream, rawCounter);
  if (request.decompress !== false && encoding) {
    const decoder = decoderFor(encoding);
    if (decoder) stream = pipeWithErrors(stream, decoder);
  }
  const decodedCounter = new ByteLimitTransform(maximumDecoded, 'Decoded HTTP response body', 'HTTP_DECOMPRESSED_BODY_TOO_LARGE');
  stream = pipeWithErrors(stream, decodedCounter);

  const checkRatio = () => {
    if (encoding && rawCounter.bytes > 0 && decodedCounter.bytes / rawCounter.bytes > maximumRatio) {
      throw new HttpBodyLimitError(`HTTP decompression ratio exceeds ${maximumRatio}:1.`, {
        code: 'HTTP_DECOMPRESSION_RATIO_EXCEEDED',
        details: { compressedBytes: rawCounter.bytes, decompressedBytes: decodedCounter.bytes, maximumRatio },
      });
    }
  };

  if (responseType === 'stream') {
    const ratioGuard = new Transform({
      transform(chunk, _encoding, callback) {
        try { checkRatio(); callback(null, chunk); } catch (error) { callback(error); }
      },
    });
    return { data: pipeWithErrors(stream, ratioGuard), rawBody: null, bytesReceived: 0, rawBytesReceived: 0, responseType };
  }

  if (request.sink) {
    const sink = typeof request.sink === 'string' ? createWriteStream(request.sink) : request.sink;
    await pipeline(stream, sink, { signal: request.signal });
    checkRatio();
    return {
      data: { path: typeof request.sink === 'string' ? request.sink : null, bytes: decodedCounter.bytes },
      rawBody: null,
      bytesReceived: decodedCounter.bytes,
      rawBytesReceived: rawCounter.bytes,
      responseType: 'sink',
    };
  }

  const chunks = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    options.onDownloadProgress?.({ loaded: decodedCounter.bytes, compressed: rawCounter.bytes, total: contentLength(headers) });
  }
  checkRatio();
  const body = Buffer.concat(chunks, decodedCounter.bytes);
  const data = await parseBody(body, responseType, headers, options);
  return { data, rawBody: body, bytesReceived: body.length, rawBytesReceived: rawCounter.bytes, responseType };
}

export async function parseBody(body, responseType, headers, options = {}) {
  if (responseType === 'buffer') return body;
  if (responseType === 'arraybuffer') return body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength);
  if (!body.length) return responseType === 'text' ? '' : null;
  const text = decodeText(body, headers.get('content-type'));
  if (responseType === 'text') return text;
  if (responseType === 'json') {
    try {
      if (options.jsonWorkers && body.length >= options.jsonThresholdBytes) return await options.jsonWorkers.parse(body, { signal: options.signal });
      return JSON.parse(text);
    } catch (cause) {
      throw new HttpParseError('Failed to parse HTTP response as JSON.', {
        cause,
        details: { bytes: body.length, contentType: headers.get('content-type', null), preview: safePreview(text) },
      });
    }
  }
  if (responseType === 'ndjson') {
    const values = [];
    const lines = text.split(/\r?\n/);
    for (let index = 0; index < lines.length; index++) {
      if (!lines[index].trim()) continue;
      try { values.push(JSON.parse(lines[index])); }
      catch (cause) { throw new HttpParseError(`Failed to parse NDJSON line ${index + 1}.`, { cause, details: { line: index + 1, preview: safePreview(lines[index]) } }); }
    }
    return values;
  }
  if (responseType === 'sse') return parseSse(text);
  return body;
}

function pipeWithErrors(source, destination) {
  const forward = (error) => { if (!destination.destroyed) destination.destroy(error); };
  source.once('error', forward);
  destination.once('close', () => source.off('error', forward));
  return source.pipe(destination);
}

function resolveResponseType(requested, contentType, status, method) {
  const type = String(requested || 'auto').toLowerCase();
  if (type !== 'auto') return type;
  if (String(method).toUpperCase() === 'HEAD' || [204, 205, 304].includes(Number(status))) return 'buffer';
  const mime = String(contentType || '').split(';', 1)[0].trim().toLowerCase();
  if (mime === 'application/json' || mime.endsWith('+json')) return 'json';
  if (mime === 'application/x-ndjson' || mime === 'application/ndjson') return 'ndjson';
  if (mime === 'text/event-stream') return 'sse';
  if (mime.startsWith('text/') || mime === 'application/xml' || mime.endsWith('+xml') || mime === 'application/x-www-form-urlencoded') return 'text';
  return 'buffer';
}
function decoderFor(encoding) {
  if (encoding === 'gzip' || encoding === 'x-gzip') return createGunzip();
  if (encoding === 'deflate') return createInflate();
  if (encoding === 'br') return createBrotliDecompress();
  if (encoding === 'identity') return null;
  return null;
}
function decodeText(body, contentType = '') {
  const charset = String(contentType).match(/charset\s*=\s*([^;]+)/i)?.[1]?.trim().toLowerCase();
  if (!charset || charset === 'utf-8' || charset === 'utf8') return body.toString('utf8');
  if (charset === 'latin1' || charset === 'iso-8859-1') return body.toString('latin1');
  if (charset === 'utf-16le' || charset === 'utf16le') return body.toString('utf16le');
  return body.toString('utf8');
}
function parseSse(text) {
  const events = [];
  let current = { event: 'message', data: [], id: null, retry: null };
  const flush = () => {
    if (current.data.length || current.id != null || current.event !== 'message') events.push({ ...current, data: current.data.join('\n') });
    current = { event: 'message', data: [], id: null, retry: null };
  };
  for (const line of text.split(/\r?\n/)) {
    if (!line) { flush(); continue; }
    if (line.startsWith(':')) continue;
    const colon = line.indexOf(':');
    const field = colon < 0 ? line : line.slice(0, colon);
    const value = colon < 0 ? '' : line.slice(colon + 1).replace(/^ /, '');
    if (field === 'data') current.data.push(value);
    else if (field === 'event') current.event = value || 'message';
    else if (field === 'id') current.id = value;
    else if (field === 'retry' && /^\d+$/.test(value)) current.retry = Number(value);
  }
  flush();
  return events;
}
function safePreview(value) { return String(value).slice(0, 512).replace(/[\u0000-\u001f\u007f]/g, ' '); }
function contentLength(headers) { const value = Number(headers.get('content-length')); return Number.isFinite(value) && value >= 0 ? value : null; }

class ByteLimitTransform extends Transform {
  constructor(maximum, label, code) { super(); this.maximum = maximum; this.label = label; this.code = code; this.bytes = 0; }
  _transform(chunk, _encoding, callback) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    this.bytes += buffer.length;
    if (this.maximum > 0 && this.bytes > this.maximum) return callback(new HttpBodyLimitError(`${this.label} exceeds ${this.maximum} bytes.`, { code: this.code, details: { bytes: this.bytes, maximum: this.maximum } }));
    callback(null, buffer);
  }
}
