'use strict';

import { Transform } from 'node:stream';
import { createWriteStream } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { FakerConfigurationError } from '../core/errors.js';

function jsonReplacer(_key, value) {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'bigint') return value.toString();
  return value;
}

function csvEscape(value) {
  if (value == null) return '';
  const normalized = value instanceof Date
    ? value.toISOString()
    : typeof value === 'object'
      ? JSON.stringify(value, jsonReplacer)
      : String(value);
  return /[",\r\n]/.test(normalized) ? `"${normalized.replace(/"/g, '""')}"` : normalized;
}

export class JsonLinesTransform extends Transform {
  constructor(options = {}) {
    super({ writableObjectMode: true, readableObjectMode: false });
    this.space = options.space ?? 0;
  }
  _transform(chunk, _encoding, callback) {
    try { callback(null, `${JSON.stringify(chunk, jsonReplacer, this.space)}\n`); }
    catch (error) { callback(error); }
  }
}

export class CsvTransform extends Transform {
  constructor(options = {}) {
    super({ writableObjectMode: true, readableObjectMode: false });
    this.headers = Array.isArray(options.headers) ? options.headers.slice() : null;
    this.includeHeader = options.includeHeader !== false;
    this._started = false;
  }
  _transform(chunk, _encoding, callback) {
    try {
      if (!this.headers) this.headers = Object.keys(chunk || {});
      let output = '';
      if (!this._started && this.includeHeader) output += `${this.headers.map(csvEscape).join(',')}\n`;
      this._started = true;
      output += `${this.headers.map((header) => csvEscape(chunk?.[header])).join(',')}\n`;
      callback(null, output);
    } catch (error) { callback(error); }
  }
}

export class JsonArrayTransform extends Transform {
  constructor(options = {}) {
    super({ writableObjectMode: true, readableObjectMode: false });
    this.pretty = options.pretty === true;
    this._first = true;
  }
  _construct(callback) { this.push('[\n'); callback(); }
  _transform(chunk, _encoding, callback) {
    try {
      const prefix = this._first ? '' : ',\n';
      this._first = false;
      const json = JSON.stringify(chunk, jsonReplacer, this.pretty ? 2 : 0);
      callback(null, `${prefix}${json}`);
    } catch (error) { callback(error); }
  }
  _flush(callback) { callback(null, '\n]\n'); }
}

export function createExporter(format, options = {}) {
  switch (String(format || 'jsonl').toLowerCase()) {
    case 'jsonl':
    case 'ndjson': return new JsonLinesTransform(options);
    case 'csv': return new CsvTransform(options);
    case 'json': return new JsonArrayTransform(options);
    default: throw new FakerConfigurationError(`Unsupported export format "${format}".`);
  }
}

export async function exportStream(readable, options = {}) {
  const format = options.format || 'jsonl';
  const exporter = createExporter(format, options);
  let writable = options.writable;
  let outputPath = null;

  if (!writable) {
    if (!options.path) throw new FakerConfigurationError('exportStream requires options.writable or options.path.');
    outputPath = resolve(options.path);
    await mkdir(dirname(outputPath), { recursive: true });
    writable = createWriteStream(outputPath, { flags: options.flags || 'w', mode: options.mode ?? 0o644 });
  }

  await pipeline(readable, exporter, writable, { signal: options.signal });
  return { format, path: outputPath, count: readable.index ?? null };
}
