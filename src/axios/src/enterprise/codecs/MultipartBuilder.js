'use strict';

import { randomBytes } from 'node:crypto';
import { Readable } from 'node:stream';

export class MultipartBuilder {
  constructor(options = {}) {
    this.boundary = options.boundary || `----rawnode-${randomBytes(18).toString('hex')}`;
    this.parts = [];
  }

  field(name, value, options = {}) {
    this.parts.push({ type: 'field', name: safeToken(name), value: value == null ? '' : String(value), contentType: options.contentType || null });
    return this;
  }

  file(name, source, options = {}) {
    if (!source) throw new TypeError('Multipart file source is required.');
    this.parts.push({
      type: 'file',
      name: safeToken(name),
      filename: safeFilename(options.filename || source.path?.split(/[\\/]/).pop() || 'blob'),
      contentType: options.contentType || 'application/octet-stream',
      source,
      size: Number.isSafeInteger(options.size) ? options.size : Buffer.isBuffer(source) || source instanceof Uint8Array ? source.byteLength : null,
    });
    return this;
  }

  headers() { return { 'Content-Type': `multipart/form-data; boundary=${this.boundary}` }; }

  contentLength() {
    let total = 0;
    for (const part of this.parts) {
      const head = this._head(part);
      total += Buffer.byteLength(head) + 2;
      if (part.type === 'field') total += Buffer.byteLength(part.value);
      else if (part.size != null) total += part.size;
      else return null;
    }
    total += Buffer.byteLength(`--${this.boundary}--\r\n`);
    return total;
  }

  stream() { return Readable.from(this.iterate()); }

  async *iterate() {
    for (const part of this.parts) {
      yield Buffer.from(this._head(part));
      if (part.type === 'field') yield Buffer.from(part.value);
      else if (Buffer.isBuffer(part.source) || part.source instanceof Uint8Array || typeof part.source === 'string') yield Buffer.from(part.source);
      else if (typeof part.source?.[Symbol.asyncIterator] === 'function' || typeof part.source?.[Symbol.iterator] === 'function') {
        for await (const chunk of part.source) yield Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      } else throw new TypeError(`Unsupported multipart source for field '${part.name}'.`);
      yield Buffer.from('\r\n');
    }
    yield Buffer.from(`--${this.boundary}--\r\n`);
  }

  _head(part) {
    const disposition = part.type === 'file'
      ? `Content-Disposition: form-data; name="${part.name}"; filename="${part.filename}"\r\nContent-Type: ${part.contentType}\r\n\r\n`
      : `Content-Disposition: form-data; name="${part.name}"${part.contentType ? `\r\nContent-Type: ${part.contentType}` : ''}\r\n\r\n`;
    return `--${this.boundary}\r\n${disposition}`;
  }
}

function safeToken(value) {
  const output = String(value || '').replace(/[\r\n\0"]/g, '_');
  if (!output) throw new TypeError('Multipart field name cannot be empty.');
  return output;
}
function safeFilename(value) { return String(value || 'blob').replace(/[\r\n\0"\\/]/g, '_'); }
