'use strict';

import path from 'node:path';
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, unlink } from 'node:fs/promises';
import { once } from 'node:events';
import { finished } from 'node:stream/promises';
import { parseBytes, parseContentType } from './support.js';
import { BadRequestError, PayloadTooLargeError, ClientAbortedError } from '../errors/index.js';

const HEADER_END = Buffer.from('\r\n\r\n');

export function multipart(options = {}) {
  return async function multipartMiddleware(req, _res, next) {
    const contentType = parseContentType(req.get?.('content-type') || req.headers?.['content-type']);
    if (contentType.type !== 'multipart/form-data') return next();
    try {
      const result = await parseMultipart(req, { ...options, boundary: contentType.parameters.boundary });
      req.body = result.fields;
      req.files = result.files;
      return next();
    } catch (error) {
      return next(error);
    }
  };
}

export async function parseMultipart(req, options = {}) {
  const boundary = String(options.boundary || '');
  if (!boundary || boundary.length > 200 || /[\r\n]/.test(boundary)) {
    throw new BadRequestError('Invalid multipart boundary', { code: 'HTTP_MULTIPART_BOUNDARY' });
  }

  const limits = {
    totalBytes: parseBytes(options.limitBytes ?? options.limit ?? 32 * 1024 * 1024),
    fileBytes: parseBytes(options.maxFileBytes ?? 16 * 1024 * 1024),
    fieldBytes: parseBytes(options.maxFieldBytes ?? 1_048_576),
    headerBytes: parseBytes(options.maxHeaderBytes ?? 16 * 1024),
    parts: Math.max(1, Number(options.maxParts || 1_000)),
    files: Math.max(0, Number(options.maxFiles ?? 32)),
    fields: Math.max(0, Number(options.maxFields ?? 1_000)),
  };

  const firstBoundary = Buffer.from(`--${boundary}`);
  const delimiter = Buffer.from(`\r\n--${boundary}`);
  let buffer = Buffer.alloc(0);
  let state = 'start';
  let current = null;
  let totalBytes = 0;
  let parts = 0;
  let fileCount = 0;
  let fieldCount = 0;
  let ended = false;
  const fields = Object.create(null);
  const files = [];
  const cleanupPaths = [];
  const signal = options.signal || req.signal;

  const abortCheck = () => {
    if (signal?.aborted || (req.aborted && !req.complete)) {
      throw new ClientAbortedError('Multipart upload aborted', { cause: signal?.reason });
    }
  };

  const writePart = async (chunk) => {
    if (!current || chunk.length === 0) return;
    current.size += chunk.length;
    const limit = current.isFile ? limits.fileBytes : limits.fieldBytes;
    if (current.size > limit) {
      throw new PayloadTooLargeError(current.isFile ? 'Uploaded file is too large' : 'Multipart field is too large', {
        code: current.isFile ? 'HTTP_MULTIPART_FILE_LIMIT' : 'HTTP_MULTIPART_FIELD_LIMIT',
        details: { field: current.name, limitBytes: limit },
      });
    }
    if (current.isFile) {
      if (!current.stream.write(chunk)) await once(current.stream, 'drain');
    } else {
      current.chunks.push(chunk);
    }
  };

  const finishPart = async () => {
    if (!current) return;
    if (current.isFile) {
      current.stream.end();
      await finished(current.stream);
      const file = {
        fieldName: current.name,
        originalName: current.originalName,
        filename: current.filename,
        path: current.path || null,
        mimeType: current.mimeType,
        encoding: current.encoding,
        size: current.size,
        headers: current.headers,
        metadata: current.metadata || null,
      };
      files.push(file);
      if (typeof options.onFileComplete === 'function') await options.onFileComplete(file, req);
    } else {
      const value = Buffer.concat(current.chunks, current.size).toString(current.charset || 'utf8');
      addField(fields, current.name, value);
      if (typeof options.onField === 'function') await options.onField(current.name, value, current, req);
    }
    current = null;
  };

  const beginPart = async (headerBlock) => {
    parts++;
    if (parts > limits.parts) throw new PayloadTooLargeError('Too many multipart parts', { code: 'HTTP_MULTIPART_PART_LIMIT' });
    const headers = parseHeaders(headerBlock, options.maxHeaders || 64);
    const disposition = parseDisposition(headers['content-disposition']);
    if (!disposition || disposition.type !== 'form-data' || !disposition.name) {
      throw new BadRequestError('Multipart part is missing a valid Content-Disposition name', { code: 'HTTP_MULTIPART_DISPOSITION' });
    }

    const originalName = disposition.filename ?? disposition['filename*'] ?? null;
    const isFile = originalName != null;
    if (isFile) {
      fileCount++;
      if (fileCount > limits.files) throw new PayloadTooLargeError('Too many uploaded files', { code: 'HTTP_MULTIPART_FILE_COUNT' });
      const safeName = sanitizeFilename(originalName, options.preservePath === true);
      const info = {
        name: disposition.name,
        fieldName: disposition.name,
        originalName,
        filename: safeName,
        mimeType: headers['content-type'] || 'application/octet-stream',
        encoding: headers['content-transfer-encoding'] || 'binary',
        headers,
        size: 0,
      };
      const destination = typeof options.onFile === 'function'
        ? await options.onFile(info, req)
        : await createTempDestination(info, options);
      const stream = destination?.stream || destination;
      if (!stream || typeof stream.write !== 'function' || typeof stream.end !== 'function') {
        throw new TypeError('multipart onFile() must return a writable stream or { stream, path }.');
      }
      if (destination?.path) cleanupPaths.push(destination.path);
      current = {
        ...info,
        isFile: true,
        stream,
        path: destination?.path || null,
        metadata: destination?.metadata || null,
      };
      return;
    }

    fieldCount++;
    if (fieldCount > limits.fields) throw new PayloadTooLargeError('Too many multipart fields', { code: 'HTTP_MULTIPART_FIELD_COUNT' });
    const parsedType = parseContentType(headers['content-type'] || 'text/plain; charset=utf-8');
    current = {
      name: disposition.name,
      isFile: false,
      chunks: [],
      size: 0,
      headers,
      charset: normalizeCharset(parsedType.parameters.charset),
    };
  };

  const process = async (final = false) => {
    while (true) {
      abortCheck();
      if (state === 'end') {
        buffer = Buffer.alloc(0);
        return;
      }

      if (state === 'start') {
        const index = buffer.indexOf(firstBoundary);
        if (index === -1) {
          if (buffer.length > firstBoundary.length + 4 || final) throw new BadRequestError('Malformed multipart preamble', { code: 'HTTP_MULTIPART_PREAMBLE' });
          return;
        }
        if (index > 0 && index > Number(options.maxPreambleBytes || 1024)) throw new BadRequestError('Multipart preamble is too large', { code: 'HTTP_MULTIPART_PREAMBLE' });
        if (buffer.length < index + firstBoundary.length + 2) return;
        buffer = buffer.subarray(index + firstBoundary.length);
        if (buffer.subarray(0, 2).equals(Buffer.from('--'))) {
          state = 'end';
          return;
        }
        if (!buffer.subarray(0, 2).equals(Buffer.from('\r\n'))) throw new BadRequestError('Malformed multipart boundary', { code: 'HTTP_MULTIPART_BOUNDARY' });
        buffer = buffer.subarray(2);
        state = 'headers';
        continue;
      }

      if (state === 'headers') {
        const index = buffer.indexOf(HEADER_END);
        if (index === -1) {
          if (buffer.length > limits.headerBytes || final) throw new PayloadTooLargeError('Multipart part headers are too large', { code: 'HTTP_MULTIPART_HEADER_LIMIT' });
          return;
        }
        if (index > limits.headerBytes) throw new PayloadTooLargeError('Multipart part headers are too large', { code: 'HTTP_MULTIPART_HEADER_LIMIT' });
        const headerBlock = buffer.subarray(0, index).toString('latin1');
        buffer = buffer.subarray(index + HEADER_END.length);
        await beginPart(headerBlock);
        state = 'body';
        continue;
      }

      if (state === 'body') {
        const index = buffer.indexOf(delimiter);
        if (index === -1) {
          const keep = delimiter.length + 4;
          if (buffer.length > keep) {
            const emitLength = buffer.length - keep;
            await writePart(buffer.subarray(0, emitLength));
            buffer = buffer.subarray(emitLength);
          }
          if (final) throw new BadRequestError('Multipart body ended before final boundary', { code: 'HTTP_MULTIPART_TRUNCATED' });
          return;
        }

        await writePart(buffer.subarray(0, index));
        await finishPart();
        buffer = buffer.subarray(index + delimiter.length);
        if (buffer.length < 2) return;
        if (buffer.subarray(0, 2).equals(Buffer.from('--'))) {
          buffer = buffer.subarray(2);
          if (buffer.subarray(0, 2).equals(Buffer.from('\r\n'))) buffer = buffer.subarray(2);
          state = 'end';
          ended = true;
          continue;
        }
        if (!buffer.subarray(0, 2).equals(Buffer.from('\r\n'))) throw new BadRequestError('Malformed multipart delimiter', { code: 'HTTP_MULTIPART_DELIMITER' });
        buffer = buffer.subarray(2);
        state = 'headers';
      }
    }
  };

  try {
    if (req._bodyConsumed && options.allowConsumed !== true) {
      throw new BadRequestError('Request body has already been consumed', { code: 'HTTP_BODY_ALREADY_CONSUMED' });
    }
    req._bodyConsumed = true;

    await consumeRequest(req, async (raw) => {
      abortCheck();
      const chunk = Buffer.isBuffer(raw) ? raw : Buffer.from(raw);
      totalBytes += chunk.length;
      if (totalBytes > limits.totalBytes) {
        throw new PayloadTooLargeError('Multipart payload is too large', {
          code: 'HTTP_MULTIPART_TOTAL_LIMIT',
          details: { limitBytes: limits.totalBytes, receivedBytes: totalBytes },
        });
      }
      // Continue draining after the closing delimiter. MIME epilogues are
      // ignored, but the request must reach a normal end for keep-alive.
      if (ended || state === 'end') return;
      buffer = buffer.length ? Buffer.concat([buffer, chunk], buffer.length + chunk.length) : chunk;
      await process(false);
    }, { signal });

    await process(true);
    if (!ended && state !== 'end') {
      throw new BadRequestError('Multipart payload is incomplete', { code: 'HTTP_MULTIPART_TRUNCATED' });
    }
    return { fields, files, bytes: totalBytes, parts };
  } catch (error) {
    const activeStream = current?.stream || null;
    if (activeStream) await destroyWritableAndWait(activeStream, options.cleanupTimeoutMs);
    if (options.cleanupOnError !== false) {
      // A WriteStream opens its file descriptor asynchronously. Waiting for
      // the stream to close before unlinking prevents the open-after-unlink
      // race that can otherwise leave a partial upload behind under load.
      await Promise.allSettled(cleanupPaths.map((file) => unlink(file)));
    }
    throw error;
  }
}


async function destroyWritableAndWait(stream, timeoutValue) {
  if (!stream) return;
  stream.once?.('error', () => {});
  try { if (!stream.destroyed) stream.destroy(); } catch {}
  if (stream.closed === true) return;

  const timeoutMs = Math.max(1, Number(timeoutValue) || 2_000);
  let timer;
  try {
    await Promise.race([
      finished(stream, { cleanup: true }).catch(() => undefined),
      new Promise((resolve) => {
        timer = setTimeout(resolve, timeoutMs);
        timer.unref?.();
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function createTempDestination(info, options) {
  const dir = path.resolve(options.uploadDir || path.join(os.tmpdir(), 'rawnode-http-uploads'));
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const filename = `${Date.now().toString(36)}-${randomUUID()}-${info.filename || 'upload'}`;
  const filePath = path.join(dir, filename);
  return {
    path: filePath,
    stream: createWriteStream(filePath, { flags: 'wx', mode: Number(options.fileMode || 0o600) }),
  };
}

function parseHeaders(block, maxHeaders) {
  const headers = Object.create(null);
  let count = 0;
  for (const line of block.split('\r\n')) {
    if (!line) continue;
    const index = line.indexOf(':');
    if (index <= 0) throw new BadRequestError('Malformed multipart header', { code: 'HTTP_MULTIPART_HEADER' });
    count++;
    if (count > maxHeaders) throw new PayloadTooLargeError('Too many multipart headers', { code: 'HTTP_MULTIPART_HEADER_COUNT' });
    const name = line.slice(0, index).trim().toLowerCase();
    const value = line.slice(index + 1).trim();
    if (headers[name]) headers[name] += `, ${value}`;
    else headers[name] = value;
  }
  return headers;
}

function parseDisposition(value) {
  if (typeof value !== 'string') return null;
  const parts = splitParameters(value);
  const type = parts.shift()?.trim().toLowerCase();
  const out = { type };
  for (const part of parts) {
    const index = part.indexOf('=');
    if (index <= 0) continue;
    const key = part.slice(0, index).trim().toLowerCase();
    let item = part.slice(index + 1).trim();
    if (item.startsWith('"') && item.endsWith('"')) item = item.slice(1, -1).replace(/\\(["\\])/g, '$1');
    if (key === 'filename*') {
      const match = /^[^']*'[^']*'(.*)$/.exec(item);
      if (match) { try { item = decodeURIComponent(match[1]); } catch {} }
    }
    out[key] = item;
  }
  return out;
}

function splitParameters(value) {
  const out = [];
  let quote = false;
  let escaped = false;
  let start = 0;
  for (let i = 0; i < value.length; i++) {
    const char = value[i];
    if (escaped) { escaped = false; continue; }
    if (char === '\\' && quote) { escaped = true; continue; }
    if (char === '"') { quote = !quote; continue; }
    if (char === ';' && !quote) { out.push(value.slice(start, i)); start = i + 1; }
  }
  out.push(value.slice(start));
  return out;
}

function sanitizeFilename(value, preservePath) {
  let name = String(value || 'upload').replace(/\0/g, '').replace(/[\r\n]/g, '');
  if (!preservePath) name = path.basename(name.replace(/\\/g, '/'));
  name = name.replace(/[<>:"|?*]/g, '_').trim();
  return name || 'upload';
}

function normalizeCharset(value) {
  const charset = String(value || 'utf8').toLowerCase().replace(/[_-]/g, '');
  if (charset === 'utf8') return 'utf8';
  if (charset === 'latin1' || charset === 'iso88591') return 'latin1';
  if (charset === 'utf16le' || charset === 'ucs2') return 'utf16le';
  return 'utf8';
}

function addField(fields, name, value) {
  if (!(name in fields)) fields[name] = value;
  else if (Array.isArray(fields[name])) fields[name].push(value);
  else fields[name] = [fields[name], value];
}

export class MultipartParser {
  constructor(options = {}) { this.options = { ...options }; }
  parse(req, boundary) { return parseMultipart(req, { ...this.options, boundary }); }
}


function consumeRequest(req, onChunk, options = {}) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let processing = Promise.resolve();
    const signal = options.signal || null;
    let abortHandler = null;

    const cleanup = () => {
      req.off('data', onData);
      req.off('end', onEnd);
      req.off('aborted', onAborted);
      req.off('error', onError);
      if (signal && abortHandler) signal.removeEventListener('abort', abortHandler);
    };
    const fail = (error) => {
      if (settled) return;
      settled = true;
      cleanup();
      try { req.resume(); } catch {}
      reject(error);
    };
    const done = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };
    const onData = (chunk) => {
      if (settled) return;
      req.pause();
      processing = processing.then(() => onChunk(chunk));
      processing.then(
        () => { if (!settled && !req.readableEnded) req.resume(); },
        fail,
      );
    };
    const onEnd = () => processing.then(done, fail);
    const onAborted = () => fail(new ClientAbortedError('Multipart upload aborted', { cause: signal?.reason }));
    const onError = (error) => fail(error);

    req.on('data', onData);
    req.once('end', onEnd);
    req.once('aborted', onAborted);
    req.once('error', onError);

    if (signal) {
      abortHandler = () => fail(new ClientAbortedError('Multipart upload aborted', { cause: signal.reason }));
      if (signal.aborted) queueMicrotask(abortHandler);
      else signal.addEventListener('abort', abortHandler, { once: true });
    }
    if (req.readableEnded) queueMicrotask(onEnd);
    else req.resume();
  });
}
