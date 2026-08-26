'use strict';

import { Duplex } from 'node:stream';
import { RawRequest } from '../http/request.js';
import { RawResponse } from '../http/response.js';
import { HttpError, PayloadTooLargeError } from '../errors/HttpError.js';
import { attachAdapterLifecycle } from './lifecycle.js';

const HOP_BY_HOP = new Set([
  'connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization',
  'te', 'trailer', 'transfer-encoding', 'upgrade',
]);

class MemorySocket extends Duplex {
  constructor(options = {}) {
    super({ readableHighWaterMark: 16 * 1024, writableHighWaterMark: 16 * 1024 });
    this.remoteAddress = options.remoteAddress || '127.0.0.1';
    this.remotePort = Number(options.remotePort || 0);
    this.encrypted = options.encrypted === true;
    this.maxResponseBytes = Math.max(0, Number(options.maxResponseBytes ?? 8 * 1024 * 1024));
    this._chunks = [];
    this._outputBytes = 0;
    this._writeError = null;
  }
  _read() {}
  _write(chunk, _encoding, callback) {
    const value = Buffer.from(chunk);
    this._outputBytes += value.length;
    if (this._writeError) {
      callback();
      return;
    }
    if (this.maxResponseBytes > 0 && this._outputBytes > this.maxResponseBytes) {
      this._writeError = new HttpError(502, `Fetch adapter response exceeds ${this.maxResponseBytes} bytes`, {
        code: 'FETCH_RESPONSE_LIMIT',
        expose: true,
        details: { limitBytes: this.maxResponseBytes, receivedBytes: this._outputBytes },
      });
      callback();
      return;
    }
    this._chunks.push(value);
    callback();
  }
  setTimeout() { return this; }
  setNoDelay() { return this; }
  setKeepAlive() { return this; }
  output() {
    if (this._writeError) throw this._writeError;
    return this._chunks.length === 1 ? this._chunks[0] : Buffer.concat(this._chunks, this._outputBytes);
  }
}


function waitForNativeResponse(res, socket) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const cleanup = () => {
      res.off?.('finish', onFinish);
      res.off?.('close', onClose);
      res.off?.('error', onError);
      socket.off?.('error', onError);
    };
    const complete = (event) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(event);
    };
    const onFinish = () => complete('finish');
    const onClose = () => complete('close');
    const onError = (error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(error);
    };
    res.once('finish', onFinish);
    res.once('close', onClose);
    res.once('error', onError);
    socket.once('error', onError);
  });
}

function headersToNode(headers) {
  const object = Object.create(null);
  const raw = [];
  for (const [name, value] of headers) {
    const key = name.toLowerCase();
    if (object[key] === undefined) object[key] = value;
    else if (Array.isArray(object[key])) object[key].push(value);
    else object[key] = [object[key], value];
    raw.push(name, value);
  }
  return { object, raw };
}

async function readWebBody(request, maxBodyBytes) {
  if (!request.body) return Buffer.alloc(0);
  const declared = Number(request.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBodyBytes) {
    throw new PayloadTooLargeError(`Fetch request body exceeds ${maxBodyBytes} bytes`, {
      code: 'FETCH_BODY_LIMIT',
      details: { limitBytes: maxBodyBytes, declaredBytes: declared },
    });
  }

  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = Buffer.from(value.buffer, value.byteOffset, value.byteLength);
      total += chunk.byteLength;
      if (total > maxBodyBytes) {
        await reader.cancel('RawNode fetch body limit exceeded').catch(() => {});
        throw new PayloadTooLargeError(`Fetch request body exceeds ${maxBodyBytes} bytes`, {
          code: 'FETCH_BODY_LIMIT',
          details: { limitBytes: maxBodyBytes, receivedBytes: total },
        });
      }
      chunks.push(chunk);
    }
  } finally {
    reader.releaseLock?.();
  }
  if (chunks.length === 0) return Buffer.alloc(0);
  if (chunks.length === 1) return chunks[0];
  return Buffer.concat(chunks, total);
}

function decodeChunked(buffer) {
  const chunks = [];
  let offset = 0;
  let total = 0;
  while (offset < buffer.length) {
    const lineEnd = buffer.indexOf('\r\n', offset, 'latin1');
    if (lineEnd === -1) throw new Error('Malformed chunked response: missing size delimiter.');
    const line = buffer.subarray(offset, lineEnd).toString('latin1').split(';', 1)[0].trim();
    const size = Number.parseInt(line, 16);
    if (!Number.isFinite(size) || size < 0) throw new Error('Malformed chunked response size.');
    offset = lineEnd + 2;
    if (size === 0) break;
    if (offset + size + 2 > buffer.length) throw new Error('Truncated chunked response.');
    const chunk = buffer.subarray(offset, offset + size);
    chunks.push(chunk);
    total += chunk.length;
    offset += size;
    if (buffer[offset] !== 13 || buffer[offset + 1] !== 10) throw new Error('Malformed chunk terminator.');
    offset += 2;
  }
  return chunks.length <= 1 ? (chunks[0] || Buffer.alloc(0)) : Buffer.concat(chunks, total);
}

function parseNativeResponse(buffer, method) {
  const boundary = buffer.indexOf('\r\n\r\n', 0, 'latin1');
  if (boundary === -1) throw new Error('RawNode fetch adapter received an incomplete HTTP response.');
  const head = buffer.subarray(0, boundary).toString('latin1');
  const lines = head.split('\r\n');
  const statusMatch = /^HTTP\/\d\.\d\s+(\d{3})(?:\s+(.*))?$/.exec(lines.shift() || '');
  if (!statusMatch) throw new Error('RawNode fetch adapter received an invalid status line.');
  const status = Number(statusMatch[1]);
  const statusText = statusMatch[2] || '';
  if (status === 101) throw new Error('WebSocket upgrades are not supported by the fetch adapter.');

  const headers = new Headers();
  let lastName = null;
  for (const line of lines) {
    if (/^[ \t]/.test(line) && lastName) {
      headers.set(lastName, `${headers.get(lastName)} ${line.trim()}`);
      continue;
    }
    const colon = line.indexOf(':');
    if (colon <= 0) continue;
    const name = line.slice(0, colon).trim();
    const value = line.slice(colon + 1).trim();
    lastName = name;
    if (!HOP_BY_HOP.has(name.toLowerCase())) headers.append(name, value);
  }

  let body = buffer.subarray(boundary + 4);
  const transferEncoding = lines.find((line) => /^transfer-encoding\s*:/i.test(line));
  if (transferEncoding && /\bchunked\b/i.test(transferEncoding)) body = decodeChunked(body);
  const noBody = String(method).toUpperCase() === 'HEAD' || (status >= 100 && status < 200) || status === 204 || status === 205 || status === 304;
  return new Response(noBody ? null : body, { status, statusText, headers });
}

/**
 * Dispatch a WHATWG Request through a RawNode application and return a WHATWG
 * Response. The bridge is bounded and intended for serverless/edge adapters;
 * native streaming HTTP workloads should use createHttp1Server().
 */
export async function dispatchFetch(app, request, options = {}) {
  if (!app || typeof app.handle !== 'function') throw new TypeError('dispatchFetch(app, request) requires a RawNode application.');
  if (!(request instanceof Request)) request = new Request(request, options.requestInit);

  // Adapters do not have the native server's listening lifecycle to trigger
  // readiness, so complete plugin boot, onReady hooks, and route freezing here.
  if (!app._ready && typeof app.ready === 'function') await app.ready();

  const maxBodyBytes = Math.max(0, Number(options.maxBodyBytes ?? 8 * 1024 * 1024));
  const maxResponseBytes = Math.max(0, Number(options.maxResponseBytes ?? 8 * 1024 * 1024));
  const url = new URL(request.url);
  const body = await readWebBody(request, maxBodyBytes);
  const socket = new MemorySocket({
    remoteAddress: typeof options.remoteAddress === 'function' ? options.remoteAddress(request) : options.remoteAddress,
    encrypted: url.protocol === 'https:',
    maxResponseBytes,
  });
  const req = new RawRequest(socket);
  const nodeHeaders = headersToNode(request.headers);
  req.method = request.method;
  req.url = `${url.pathname}${url.search}`;
  req.originalUrl = req.url;
  req.headers = nodeHeaders.object;
  if (!req.headers.host) req.headers.host = url.host;
  req.rawHeaders = nodeHeaders.raw;
  req.httpVersion = '1.1';
  req.httpVersionMajor = 1;
  req.httpVersionMinor = 1;
  req.complete = true;
  if (body.length) req.push(body);
  req.push(null);

  const res = new RawResponse(req);
  res.assignSocket(socket);
  const lifecycle = attachAdapterLifecycle(app, req, res, {
    transport: options.transport || 'fetch',
    requestBytes: body.length,
    responseBytes: () => socket._outputBytes,
    context: options.context,
    automatic: false,
  });
  const finished = waitForNativeResponse(res, socket);
  let rejectAbort;
  let abortReason = null;
  const aborted = new Promise((_, reject) => { rejectAbort = reject; });
  // Observe cancellation before inspecting an already-aborted signal so the
  // rejection is owned by this invocation in the same turn.
  const completionPromise = Promise.race([finished, aborted]);
  const abort = () => {
    if (abortReason || res.writableFinished) return;
    abortReason = request.signal.reason || Object.assign(new Error('Fetch request aborted'), {
      name: 'AbortError',
      code: 'FETCH_REQUEST_ABORTED',
    });
    lifecycle?.finalize('aborted', abortReason);
    // Reject first so a synthetic close cannot hide the caller's reason.
    rejectAbort(abortReason);
    try { req.destroy(); } catch {}
  };
  if (request.signal?.aborted) abort();
  else request.signal?.addEventListener('abort', abort, { once: true });

  try {
    if (abortReason) await completionPromise;
    const result = app.handle(req, res);
    if (result && typeof result.then === 'function') await Promise.race([result, aborted]);
    const completion = await completionPromise;
    if (completion === 'close' && !res.writableFinished) {
      const error = Object.assign(new Error('Fetch adapter response closed before completion'), {
        code: 'FETCH_RESPONSE_CLOSED',
      });
      lifecycle?.finalize('close', error);
      throw error;
    }
    const response = parseNativeResponse(socket.output(), request.method);
    lifecycle?.finalize(completion);
    return response;
  } catch (error) {
    if (Number.isInteger(error?.status) && !res.headersSent) {
      res.statusCode = error.status;
    }
    lifecycle?.finalize(request.signal?.aborted ? 'aborted' : 'error', error);
    throw error;
  } finally {
    request.signal?.removeEventListener?.('abort', abort);
    if (!socket.destroyed) socket.destroy();
  }
}

export function createFetchHandler(app, options = {}) {
  return (request, context = undefined) => dispatchFetch(app, request, {
    ...options,
    context,
  });
}

export const createServerlessHandler = createFetchHandler;
export default createFetchHandler;
