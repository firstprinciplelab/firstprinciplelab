import http from 'node:http';
import path from 'node:path';

const MIME_BY_EXTENSION = Object.freeze({ '.png':'image/png', '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.svg':'image/svg+xml' });

function json(res, status, value) {
  const body = Buffer.from(JSON.stringify(value));
  res.writeHead(status, { 'content-type': 'application/json', 'content-length': body.length });
  res.end(body);
}

function safeFileName(value) {
  const base = path.posix.basename(String(value || '')).replace(/[^a-zA-Z0-9._-]/g, '-');
  if (!base || base === '.' || base === '..') throw Object.assign(new Error('A safe file name is required.'), { code: 'MEDIA_NAME_INVALID', status: 400 });
  return base;
}

export function createUploadServer(app, options = {}) {
  const token = options.token || 'media-test-token';
  const maxBytes = Math.max(1, Number(options.maxBytes || 256 * 1024));
  return http.createServer(async (req, res) => {
    if (req.method !== 'POST' || !req.url?.startsWith('/media/')) return json(res, 404, { ok: false, error: { code: 'NOT_FOUND' } });
    const controller = new AbortController();
    const abort = () => { if (!controller.signal.aborted) controller.abort(Object.assign(new Error('HTTP upload disconnected.'), { code: 'MEDIA_UPLOAD_ABORTED' })); };
    req.once('aborted', abort);
    res.once('close', () => { if (!res.writableEnded) abort(); });
    try {
      if (req.headers.authorization !== `Bearer ${token}`) throw Object.assign(new Error('Authentication required.'), { code: 'UNAUTHENTICATED', status: 401 });
      if (req.headers['x-media-ability'] !== 'fs.write') throw Object.assign(new Error('Upload ability denied.'), { code: 'FORBIDDEN', status: 403 });
      const name = safeFileName(decodeURIComponent(req.url.slice('/media/'.length)));
      const extension = path.extname(name).toLowerCase();
      const expectedMime = MIME_BY_EXTENSION[extension];
      const contentType = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
      if (!expectedMime || contentType !== expectedMime) throw Object.assign(new Error('MIME type and extension are not allowed.'), { code: 'MEDIA_TYPE_INVALID', status: 415 });
      const length = Number(req.headers['content-length'] || 0);
      if (!Number.isSafeInteger(length) || length < 1 || length > maxBytes) throw Object.assign(new Error(`Upload must be 1..${maxBytes} bytes.`), { code: 'MEDIA_SIZE_INVALID', status: 413 });
      const objectPath = `products/${name}`;
      const result = await app.disk('public').put(objectPath, req, {
        contentType, contentLength: length, maxBytes, ownerId: 'media-user', visibility: 'public',
        tags: ['product-media'], metadata: { originalName: name }, signal: controller.signal,
      }, { tenantId: 'public', requestId: req.headers['x-request-id'] || null, authContext: { userId: 'media-user', roles: ['media-editor'] } });
      return json(res, 201, { ok: true, objectPath, url: `/assets/images/${objectPath}`, sha256: result.hashes.sha256, size: result.metadata.size });
    } catch (error) {
      if (!res.headersSent) json(res, Number(error.status) || 500, { ok: false, error: { code: error.code || 'MEDIA_UPLOAD_FAILED', message: error.expose === false ? 'Upload failed.' : error.message } });
      else res.destroy(error);
    } finally { req.off('aborted', abort); }
  });
}
