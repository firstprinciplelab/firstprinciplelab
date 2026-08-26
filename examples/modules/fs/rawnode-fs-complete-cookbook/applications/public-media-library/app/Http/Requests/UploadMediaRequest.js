import path from 'node:path';
const ALLOWED = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']);
export class UploadMediaRequest {
  constructor(options = {}) { this.maxBytes = Number(options.maxBytes) || 5 * 1024 * 1024; }
  validate(input = {}) {
    const filename = path.basename(String(input.filename || '')).replace(/[^a-zA-Z0-9._-]+/g, '-');
    const contentType = String(input.contentType || '').toLowerCase();
    const contentLength = Number(input.contentLength);
    if (!filename || filename === '.' || filename === '..') throw Object.assign(new Error('A safe filename is required.'), { code: 'MEDIA_FILENAME_INVALID', status: 422 });
    if (!ALLOWED.has(contentType)) throw Object.assign(new Error('Unsupported media MIME type.'), { code: 'MEDIA_MIME_INVALID', status: 415 });
    if (!Number.isSafeInteger(contentLength) || contentLength < 1 || contentLength > this.maxBytes) throw Object.assign(new Error('Media size is outside the accepted range.'), { code: 'MEDIA_SIZE_INVALID', status: 413 });
    return { ...input, filename, contentType, contentLength };
  }
}
export default UploadMediaRequest;
