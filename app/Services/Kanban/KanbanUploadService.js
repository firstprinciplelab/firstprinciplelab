// app/Services/Kanban/KanbanUploadService.js
'use strict';

import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';

const DEFAULT_MIME_TYPES = new Set([
  'image/jpeg', 'image/png', 'image/gif', 'image/webp',
  'application/pdf', 'text/plain', 'text/csv', 'application/json',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);
const DEFAULT_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp', '.pdf', '.txt', '.csv', '.json', '.xls', '.xlsx', '.docx']);

function cleanSegment(value, fallback = 'file') {
  return String(value || '').trim().replace(/[^a-zA-Z0-9_.-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 120) || fallback;
}
function cleanPath(value) { return String(value || '').replace(/\\/g, '/').split('/').map((part) => cleanSegment(part, '')).filter(Boolean).join('/'); }
function boundary(contentType) { const match = /boundary=(?:(?:"([^"]+)")|([^;]+))/i.exec(contentType || ''); return match ? (match[1] || match[2] || '').trim() : ''; }
function contentDisposition(value) { const out = {}; for (const part of String(value || '').split(';')) { const [key, ...rest] = part.trim().split('='); if (!key || !rest.length) continue; let current = rest.join('=').trim(); if (current.startsWith('"') && current.endsWith('"')) current = current.slice(1, -1); out[key.trim().toLowerCase()] = current; } return out; }

async function readBuffer(raw, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = []; let total = 0; let done = false;
    const fail = (error) => { if (done) return; done = true; reject(error); };
    raw.on('data', (chunk) => {
      if (done) return;
      total += chunk.length;
      if (total > maxBytes) {
        raw.destroy?.();
        return fail(Object.assign(new Error('Upload is too large.'), { statusCode: 413 }));
      }
      chunks.push(chunk);
    });
    raw.on('end', () => { if (!done) { done = true; resolve(Buffer.concat(chunks, total)); } });
    raw.on('error', fail);
  });
}

function parseFiles(buffer, multipartBoundary, fieldName = 'file') {
  const marker = Buffer.from(`--${multipartBoundary}`);
  const files = [];
  let cursor = 0;
  while (cursor < buffer.length) {
    const start = buffer.indexOf(marker, cursor); if (start === -1) break;
    const partStart = start + marker.length;
    const next = buffer.indexOf(marker, partStart); if (next === -1) break;
    let part = buffer.subarray(partStart, next); cursor = next;
    if (part.length >= 2 && part[0] === 45 && part[1] === 45) break;
    if (part.length >= 2 && part[0] === 13 && part[1] === 10) part = part.subarray(2);
    if (part.length >= 2 && part.at(-2) === 13 && part.at(-1) === 10) part = part.subarray(0, -2);
    const headerEnd = part.indexOf(Buffer.from('\r\n\r\n')); if (headerEnd === -1) continue;
    const headerText = part.subarray(0, headerEnd).toString('latin1');
    const content = part.subarray(headerEnd + 4);
    const headers = {};
    for (const line of headerText.split('\r\n')) { const index = line.indexOf(':'); if (index !== -1) headers[line.slice(0, index).trim().toLowerCase()] = line.slice(index + 1).trim(); }
    const disposition = contentDisposition(headers['content-disposition']);
    if (disposition.name !== fieldName || !disposition.filename) continue;
    files.push({ filename: path.basename(disposition.filename), contentType: String(headers['content-type'] || 'application/octet-stream').toLowerCase(), buffer: content });
  }
  return files;
}

function kindFor(mime) {
  if (String(mime).startsWith('image/')) return 'image';
  if (/spreadsheet|excel|csv/.test(String(mime))) return 'spreadsheet';
  if (/pdf|word|text|json/.test(String(mime))) return 'document';
  return 'file';
}

export class KanbanUploadService {
  constructor({ storage = null, disk = process.env.KANBAN_UPLOAD_DISK || 'private', prefix = process.env.KANBAN_UPLOAD_PREFIX || 'kanban' } = {}) {
    this.storage = storage;
    this.diskName = disk;
    this.prefix = prefix;
    this.maxBytes = Number(process.env.KANBAN_UPLOAD_MAX_BYTES || 15 * 1024 * 1024);
    this.maxFiles = Number(process.env.KANBAN_UPLOAD_MAX_FILES || 8);
  }

  disk() {
    if (!this.storage?.disk) throw new Error('RawNode storage manager is required for Kanban uploads.');
    return this.storage.disk(this.diskName);
  }

  async parseRequest(req) {
    const raw = req.raw || req;
    const contentType = String(req.header?.('content-type', '') || raw.headers?.['content-type'] || '');
    const multipartBoundary = boundary(contentType);
    if (!multipartBoundary) throw Object.assign(new Error('Invalid multipart upload: missing boundary.'), { statusCode: 400 });
    const body = await readBuffer(raw, this.maxBytes * this.maxFiles);
    const files = parseFiles(body, multipartBoundary, 'file');
    if (!files.length) throw Object.assign(new Error('No file was uploaded.'), { statusCode: 422 });
    if (files.length > this.maxFiles) throw Object.assign(new Error(`A maximum of ${this.maxFiles} files may be uploaded at once.`), { statusCode: 422 });
    return files;
  }

  validate(file) {
    const extension = path.extname(file.filename || '').toLowerCase();
    if (!DEFAULT_MIME_TYPES.has(file.contentType) || !DEFAULT_EXTENSIONS.has(extension)) {
      throw Object.assign(new Error('Unsupported attachment type.'), { statusCode: 415 });
    }
    if (file.buffer.length > this.maxBytes) throw Object.assign(new Error('Attachment is too large.'), { statusCode: 413 });
  }

  async store({ file, boardId, taskId, uploaderId }) {
    this.validate(file);
    const extension = path.extname(file.filename || '').toLowerCase() || '.bin';
    const base = cleanSegment(path.basename(file.filename || 'attachment', extension), 'attachment');
    const storedName = `${Date.now()}-${base}-${randomUUID()}${extension}`;
    const objectPath = cleanPath(`${this.prefix}/boards/${boardId}/tasks/${taskId}/${storedName}`);
    const sha256 = createHash('sha256').update(file.buffer).digest('hex');
    const result = await this.disk().put(objectPath, Readable.from([file.buffer]), {
      contentType: file.contentType,
      maxBytes: this.maxBytes,
      metadata: { originalName: file.filename, storedName, boardId, taskId, uploaderId, sha256, kind: 'kanban-task-attachment' },
    });
    return { objectPath, storedName, sha256, kind: kindFor(file.contentType), result };
  }
}

export default KanbanUploadService;
