'use strict';

import { createGzip } from 'node:zlib';
import { once } from 'node:events';
import { finished } from 'node:stream/promises';

function octal(value, width) {
  const text = Math.max(0, Number(value || 0)).toString(8);
  return `${text.padStart(width - 1, '0')}\0`;
}
function writeString(buffer, value, offset, length) {
  Buffer.from(String(value || '')).copy(buffer, offset, 0, length);
}
function splitName(name) {
  const normalized = String(name || 'file').replace(/^\/+/, '').replace(/\.\.(?:\/|$)/g, '');
  if (Buffer.byteLength(normalized) <= 100) return { name: normalized, prefix: '' };
  const parts = normalized.split('/');
  const base = parts.pop();
  const prefix = parts.join('/');
  if (Buffer.byteLength(base) > 100 || Buffer.byteLength(prefix) > 155) throw new Error(`TAR path is too long: ${normalized}`);
  return { name: base, prefix };
}
function header(name, size, options = {}) {
  const value = Buffer.alloc(512, 0);
  const split = splitName(name);
  writeString(value, split.name, 0, 100);
  writeString(value, octal(options.mode || 0o600, 8), 100, 8);
  writeString(value, octal(0, 8), 108, 8);
  writeString(value, octal(0, 8), 116, 8);
  writeString(value, octal(size, 12), 124, 12);
  writeString(value, octal(Math.floor((options.mtime || Date.now()) / 1000), 12), 136, 12);
  value.fill(0x20, 148, 156);
  value[156] = 0x30;
  writeString(value, 'ustar\0', 257, 6);
  writeString(value, '00', 263, 2);
  writeString(value, options.uname || 'first-principle-lab', 265, 32);
  writeString(value, options.gname || 'first-principle-lab', 297, 32);
  writeString(value, split.prefix, 345, 155);
  const checksum = value.reduce((sum, byte) => sum + byte, 0);
  writeString(value, `${checksum.toString(8).padStart(6, '0')}\0 `, 148, 8);
  return value;
}

async function write(destination, chunk) {
  if (!destination.write(chunk)) await once(destination, 'drain');
}

export class TarGzipBuilder {
  constructor(options = {}) {
    this.gzipOptions = { level: Number(options.level || 9), mtime: 0 };
  }

  async build(entries, destination) {
    const gzip = createGzip(this.gzipOptions);
    gzip.pipe(destination);
    const completion = finished(destination);
    for (const entry of entries) {
      await write(gzip, header(entry.name, entry.size, entry));
      let written = 0;
      for await (const chunk of await entry.openStream()) {
        const value = Buffer.from(chunk);
        written += value.length;
        await write(gzip, value);
      }
      if (written !== Number(entry.size)) throw new Error(`TAR entry '${entry.name}' changed during handoff creation.`);
      const padding = (512 - (written % 512)) % 512;
      if (padding) await write(gzip, Buffer.alloc(padding));
    }
    await write(gzip, Buffer.alloc(1024));
    gzip.end();
    await completion;
    return true;
  }
}

export default TarGzipBuilder;
