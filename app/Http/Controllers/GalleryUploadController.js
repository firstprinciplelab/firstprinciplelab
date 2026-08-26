'use strict';

import crypto from 'node:crypto';

const IMAGE_TYPES = new Map([
  ['image/png', 'png'],
  ['image/jpeg', 'jpg'],
  ['image/webp', 'webp'],
  ['image/gif', 'gif'],
]);

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

function json(res, status, payload) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

function h(req, name, fallback = '') {
  return String(req.headers?.[name.toLowerCase()] ?? fallback);
}

function safeUser(req) {
  const user = req.user || {};
  return {
    id: String(user.id || user._id || user.sub || 'guest'),
    roles: Array.isArray(user.roles) ? user.roles : [],
  };
}

export class GalleryUploadController {
  async store(req, res) {
    const storage = req.app.resolve('fs');
    const user = safeUser(req);

    const contentType = h(req, 'content-type').split(';')[0].toLowerCase();
    const ext = IMAGE_TYPES.get(contentType);

    if (!ext) {
      return json(res, 415, {
        ok: false,
        error: 'UNSUPPORTED_IMAGE_TYPE',
      });
    }

    const id = crypto.randomUUID();
    const uri = `local://local/uploads/gallery/${encodeURIComponent(user.id)}/${id}.${ext}`;

    try {
      const result = await storage.write(uri, req, {
        maxBytes: MAX_IMAGE_BYTES,
        contentType,
        authContext: {
          userId: user.id,
          roles: user.roles,
        },
        metadata: {
          ownerId: user.id,
          originalName: decodeURIComponent(h(req, 'x-file-name', 'image')),
          kind: 'gallery-image',
          tags: ['gallery', 'image'],
        },
      });

      return json(res, 201, {
        ok: true,
        uri,
        url: `/files/uploads/gallery/${encodeURIComponent(user.id)}/${id}.${ext}`,
        size: result.metadata?.size ?? null,
        sha256: result.hashes?.sha256 ?? null,
      });
    } catch (error) {
      return json(res, error.status || 500, {
        ok: false,
        error: error.code || 'UPLOAD_FAILED',
        message: error.message,
      });
    }
  }
}

export default GalleryUploadController;