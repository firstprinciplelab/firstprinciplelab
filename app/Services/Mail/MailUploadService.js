// app/Services/Mail/MailUploadService.js

import { dotenv } from '#dotenv';

dotenv.cascadeConfigSync();

import path from 'node:path';
import crypto, { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import MailAttachment from '#models/MailAttachment.js';
import { clean, currentUserId, httpError, idOf } from './MailSupport.js';

const DEFAULT_ALLOWED_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/json',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/zip',
]);

const DEFAULT_ALLOWED_EXTENSIONS = new Set([
  '.jpg', '.jpeg', '.png', '.gif', '.webp',
  '.pdf', '.txt', '.csv', '.json', '.xls', '.xlsx', '.docx', '.zip',
]);

function cleanSegment(value, fallback = 'file') {
  return String(value || '')
    .trim()
    .replace(/[^a-zA-Z0-9_.-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 140) || fallback;
}

function cleanObjectPath(value) {
  return String(value || '')
    .replace(/\\/g, '/')
    .split('/')
    .map((part) => cleanSegment(part, ''))
    .filter(Boolean)
    .join('/');
}

function multipartBoundary(contentType) {
  const match = /boundary=(?:(?:"([^"]+)")|([^;]+))/i.exec(contentType || '');
  return match ? (match[1] || match[2] || '').trim() : '';
}

function parseContentDisposition(value) {
  const out = Object.create(null);
  for (const part of String(value || '').split(';')) {
    const [rawKey, ...rest] = part.trim().split('=');
    if (!rawKey || rest.length === 0) continue;
    const key = rawKey.trim().toLowerCase();
    let item = rest.join('=').trim();
    if (item.startsWith('"') && item.endsWith('"')) item = item.slice(1, -1);
    out[key] = item;
  }
  return out;
}

async function readRequestBuffer(raw, maxBytes) {
  if (!raw || typeof raw.on !== 'function') {
    throw httpError(400, 'Multipart request stream is unavailable.', 'MAIL_UPLOAD_STREAM_MISSING');
  }

  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let done = false;

    const fail = (error) => {
      if (done) return;
      done = true;
      reject(error);
    };

    raw.on('data', (chunk) => {
      if (done) return;
      total += chunk.length;
      if (total > maxBytes) {
        const error = httpError(413, 'Upload request is too large.', 'MAIL_UPLOAD_REQUEST_TOO_LARGE');
        try { raw.destroy?.(); } catch {}
        return fail(error);
      }
      chunks.push(chunk);
    });

    raw.on('end', () => {
      if (done) return;
      done = true;
      resolve(Buffer.concat(chunks, total));
    });

    raw.on('error', fail);
  });
}

function parseMultipart(buffer, boundary) {
  const marker = Buffer.from(`--${boundary}`);
  const fields = Object.create(null);
  const files = [];
  let cursor = 0;

  while (cursor < buffer.length) {
    const start = buffer.indexOf(marker, cursor);
    if (start === -1) break;
    const partStart = start + marker.length;
    const next = buffer.indexOf(marker, partStart);
    if (next === -1) break;

    let part = buffer.subarray(partStart, next);
    cursor = next;

    if (part.length >= 2 && part[0] === 45 && part[1] === 45) break;
    if (part.length >= 2 && part[0] === 13 && part[1] === 10) part = part.subarray(2);
    if (part.length >= 2 && part[part.length - 2] === 13 && part[part.length - 1] === 10) {
      part = part.subarray(0, part.length - 2);
    }

    const headerEnd = part.indexOf(Buffer.from('\r\n\r\n'));
    if (headerEnd === -1) continue;

    const headerText = part.subarray(0, headerEnd).toString('latin1');
    const content = part.subarray(headerEnd + 4);
    const headers = Object.create(null);

    for (const line of headerText.split('\r\n')) {
      const index = line.indexOf(':');
      if (index === -1) continue;
      headers[line.slice(0, index).trim().toLowerCase()] = line.slice(index + 1).trim();
    }

    const disposition = parseContentDisposition(headers['content-disposition']);
    const name = disposition.name || '';
    if (!name) continue;

    if (disposition.filename) {
      files.push({
        fieldName: name,
        filename: path.basename(disposition.filename),
        contentType: String(headers['content-type'] || 'application/octet-stream').toLowerCase(),
        buffer: content,
      });
      continue;
    }

    const text = content.toString('utf8');
    if (fields[name] === undefined) fields[name] = text;
    else if (Array.isArray(fields[name])) fields[name].push(text);
    else fields[name] = [fields[name], text];
  }

  return { fields, files };
}

function fileDto(attachment) {
  return {
    id: idOf(attachment),
    filename: attachment.get?.('filename') || attachment.filename || '',
    mime_type: attachment.get?.('mime_type') || attachment.mime_type || 'application/octet-stream',
    size: Number(attachment.get?.('size') || attachment.size || 0),
    inline: attachment.get?.('inline') === true || attachment.inline === true,
    source: attachment.get?.('source') || attachment.source || 'compose',
    download_url: `/admin/mail/attachments/${encodeURIComponent(idOf(attachment))}/download`,
    created_at: attachment.get?.('createdAt') || attachment.createdAt || null,
  };
}

export default class MailUploadService {
  constructor({
    storage = null,
    logger = console,
    disk = process.env.MAIL_ATTACHMENT_DISK || 'private',
    prefix = process.env.MAIL_ATTACHMENT_PREFIX || 'mail',
  } = {}) {
    this.storage = storage;
    this.logger = logger || console;
    this.diskName = disk;
    this.prefix = cleanObjectPath(prefix || 'mail');
    this.maxFileBytes = Math.max(1024, Number(process.env.MAIL_ATTACHMENT_MAX_BYTES || 15 * 1024 * 1024));
    this.maxFiles = Math.max(1, Number(process.env.MAIL_ATTACHMENT_MAX_FILES || 10));
    this.maxRequestBytes = Math.max(
      this.maxFileBytes,
      Number(process.env.MAIL_ATTACHMENT_REQUEST_MAX_BYTES || (this.maxFileBytes * this.maxFiles + 1024 * 1024)),
    );
    this.allowedTypes = DEFAULT_ALLOWED_TYPES;
    this.allowedExtensions = DEFAULT_ALLOWED_EXTENSIONS;
  }

  disk(name = this.diskName) {
    if (!this.storage?.disk) {
      throw httpError(
        500,
        'RawNode private storage is required for mail attachments.',
        'MAIL_STORAGE_UNAVAILABLE',
      );
    }

    const requested = clean(name || this.diskName, 64) || 'private';
    const mounts = this.storage?.config?.()?.mounts || {};
    const configured = Object.keys(mounts);

    if (configured.length > 0 && !mounts[requested]) {
      throw httpError(
        500,
        `Mail attachment disk '${requested}' is not configured.`,
        'MAIL_STORAGE_MOUNT_MISSING',
        {
          requested,
          configured_mounts: configured,
          hint: `Add filesystem.mounts.${requested} or change MAIL_ATTACHMENT_DISK.`,
        },
      );
    }

    return this.storage.disk(requested);
  }

  validate(file) {
    const extension = path.extname(file?.filename || '').toLowerCase();
    if (!file?.buffer || !Buffer.isBuffer(file.buffer)) {
      throw httpError(422, 'Invalid attachment payload.', 'MAIL_ATTACHMENT_INVALID');
    }
    if (file.buffer.length <= 0) {
      throw httpError(422, 'Attachment is empty.', 'MAIL_ATTACHMENT_EMPTY');
    }
    if (file.buffer.length > this.maxFileBytes) {
      throw httpError(413, `Attachment exceeds the ${Math.ceil(this.maxFileBytes / 1024 / 1024)} MB limit.`, 'MAIL_ATTACHMENT_TOO_LARGE');
    }
    if (!this.allowedTypes.has(String(file.contentType || '').toLowerCase()) || !this.allowedExtensions.has(extension)) {
      throw httpError(415, 'This attachment type is not allowed.', 'MAIL_ATTACHMENT_TYPE_UNSUPPORTED', {
        mime_type: file.contentType,
        extension,
      });
    }
  }

  async parseRequest(req) {
    const raw = req?.raw || req;
    const contentType = String(req?.header?.('content-type', '') || raw?.headers?.['content-type'] || '');
    const boundary = multipartBoundary(contentType);
    if (!boundary) throw httpError(400, 'Invalid multipart request: boundary is missing.', 'MAIL_MULTIPART_BOUNDARY_MISSING');
    const buffer = await readRequestBuffer(raw, this.maxRequestBytes);
    const parsed = parseMultipart(buffer, boundary);
    if (parsed.files.length > this.maxFiles) {
      throw httpError(422, `At most ${this.maxFiles} attachments may be uploaded at once.`, 'MAIL_ATTACHMENT_COUNT_EXCEEDED');
    }
    return parsed;
  }

  async storeFiles({ req, draftToken, messageId = null, source = 'compose', files = [] }) {
    const uploaderId = currentUserId(req);
    if (!uploaderId && source !== 'inbound') throw httpError(401, 'Unauthenticated.', 'UNAUTHENTICATED');
    const token = clean(draftToken, 200) || crypto.randomUUID();
    const stored = [];

    for (const file of files.slice(0, this.maxFiles)) {
      this.validate(file);
      const extension = path.extname(file.filename || '').toLowerCase();
      const base = cleanSegment(path.basename(file.filename || 'attachment', extension), 'attachment');
      const storedName = `${Date.now()}-${randomUUID()}-${base}${extension || ''}`;
      const ownerSegment = uploaderId || 'inbound';
      const objectPath = cleanObjectPath(`${this.prefix}/${ownerSegment}/${token}/${storedName}`);
      const sha256 = crypto.createHash('sha256').update(file.buffer).digest('hex');
      const disk = this.disk();

      await disk.put(objectPath, Readable.from([file.buffer]), {
        contentType: file.contentType,
        maxBytes: this.maxFileBytes,
        metadata: {
          originalName: file.filename,
          storedName,
          uploaderId,
          draftToken: token,
          messageId: messageId ? String(messageId) : '',
          kind: 'mail-attachment',
          source,
          sha256,
        },
        attrs: { area: 'mail', kind: 'attachment' },
        authContext: {
          userId: uploaderId || (source === 'inbound' ? 'mailgun-inbound' : ''),
          role: req?.user?.role || req?.authUser?.role || (source === 'inbound' ? 'system' : ''),
        },
      });

      const attachment = await MailAttachment.create({
        message_id: messageId || null,
        draft_token: messageId ? '' : token,
        disk: this.diskName,
        path: objectPath,
        filename: clean(file.filename, 255),
        mime_type: String(file.contentType || 'application/octet-stream').toLowerCase(),
        size: file.buffer.length,
        sha256,
        uploaded_by: uploaderId,
        inline: false,
        content_id: '',
        source,
        metadata: { stored_name: storedName, field_name: file.fieldName || 'file' },
      });

      stored.push(attachment);
      if ((stored.length & 7) === 0) await new Promise((resolve) => setImmediate(resolve));
    }

    return { draftToken: token, attachments: stored, data: stored.map(fileDto) };
  }

  async attachDraftFiles({ draftToken, userId, messageId }) {
    const token = clean(draftToken, 200);
    if (!token || !messageId) return [];
    const attachments = await MailAttachment.forDraft(token, userId).get();
    for (const attachment of attachments) {
      attachment.set('message_id', messageId).set('draft_token', '');
      await attachment.save();
    }
    return attachments;
  }

  async delete(attachment) {
    if (!attachment) return false;
    try {
      await this.disk(attachment.get?.('disk') || attachment.disk || this.diskName)
        .delete(attachment.get?.('path') || attachment.path);
    } catch (error) {
      this.logger?.warn?.('[MailUploadService] Storage delete failed:', error?.message || error);
    }
    if (typeof attachment.delete === 'function') await attachment.delete();
    else {
      attachment.set?.('deletedAt', new Date());
      await attachment.save?.();
    }
    return true;
  }

  async read(attachment) {
    if (!attachment) throw httpError(404, 'Attachment not found.', 'MAIL_ATTACHMENT_NOT_FOUND');
    return this.disk(attachment.get?.('disk') || attachment.disk || this.diskName)
      .read(attachment.get?.('path') || attachment.path);
  }

  static dto(attachment) { return fileDto(attachment); }
}