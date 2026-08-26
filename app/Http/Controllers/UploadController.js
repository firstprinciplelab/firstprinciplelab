'use strict';

import crypto from 'node:crypto';
import { pipeline } from 'node:stream/promises';

const IMAGE_TYPES = new Map([
  ['image/png', 'png'],
  ['image/jpeg', 'jpg'],
  ['image/webp', 'webp'],
  ['image/gif', 'gif'],
]);

const MAX_AVATAR_BYTES = 5 * 1024 * 1024;

function json(res, status, payload) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

function header(req, name, fallback = '') {
  return String(req.headers?.[name.toLowerCase()] ?? req.headers?.[name] ?? fallback);
}

function safeUser(req) {
  const user = req.user || req.auth?.user || req.session?.user || null;

  return {
    id: String(user?.id || user?._id || user?.sub || 'guest'),
    roles: Array.isArray(user?.roles) ? user.roles : [],
  };
}

function safeFileName(value) {
  const decoded = decodeURIComponent(String(value || 'upload'));
  return decoded
    .replace(/[\\/:*?"<>|\u0000-\u001F]/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 120);
}

function publicUrlFromUri(uri) {
  // local://local/uploads/avatars/u1/a.png -> /files/uploads/avatars/u1/a.png
  const u = new URL(uri);
  return `/files${u.pathname}`;
}

export class UploadController {
  async form(req, res) {
    const view = req.app.resolve('view');

    return view.render(res, 'uploads.avatar', {
      title: 'Upload avatar',
    });
  }

  async storeAvatar(req, res) {
    const storage = req.app.resolve('fs');
    const user = safeUser(req);

    const contentType = header(req, 'content-type').split(';')[0].trim().toLowerCase();
    const extension = IMAGE_TYPES.get(contentType);

    if (!extension) {
      return json(res, 415, {
        ok: false,
        error: 'UNSUPPORTED_IMAGE_TYPE',
        message: 'Only PNG, JPEG, WEBP, and GIF images are allowed.',
      });
    }

    const declaredSize = Number(header(req, 'content-length', '0'));
    if (Number.isFinite(declaredSize) && declaredSize > MAX_AVATAR_BYTES) {
      return json(res, 413, {
        ok: false,
        error: 'UPLOAD_TOO_LARGE',
        maxBytes: MAX_AVATAR_BYTES,
      });
    }

    const originalName = safeFileName(header(req, 'x-file-name', 'avatar'));
    const id = crypto.randomUUID();
    const uri = `local://local/uploads/avatars/${encodeURIComponent(user.id)}/${id}.${extension}`;

    try {
      const result = await storage.write(uri, req, {
        contentType,
        maxBytes: MAX_AVATAR_BYTES,
        authContext: {
          userId: user.id,
          roles: user.roles,
        },
        metadata: {
          ownerId: user.id,
          originalName,
          kind: 'avatar',
          uploadedVia: 'raw-stream',
          visibility: 'private',
          tags: ['avatar', 'image'],
        },
        acl: {
          ownerId: user.id,
          public: false,
          grants: [],
        },
      });

      return json(res, 201, {
        ok: true,
        uri,
        url: publicUrlFromUri(uri),
        size: result.metadata?.size ?? null,
        contentType: result.metadata?.contentType ?? contentType,
        sha256: result.hashes?.sha256 ?? null,
        metadata: result.metadata,
      });
    } catch (error) {
      return json(res, error.status || 500, {
        ok: false,
        error: error.code || 'UPLOAD_FAILED',
        message: error.message,
      });
    }
  }

  async show(req, res) {
    const storage = req.app.resolve('fs');

    const relativePath = String(req.params?.path || req.params?.['*'] || '').replace(/^\/+/, '');
    const uri = `local://local/${relativePath}`;

    try {
      const meta = await storage.getMetadata(uri, {
        authContext: {
          userId: req.user?.id || req.user?._id || 'guest',
          roles: req.user?.roles || [],
        },
      });

      const stream = await storage.read(uri, {
        range: header(req, 'range') || undefined,
        authContext: {
          userId: req.user?.id || req.user?._id || 'guest',
          roles: req.user?.roles || [],
        },
      });

      res.writeHead(200, {
        'content-type': meta?.contentType || 'application/octet-stream',
        'cache-control': 'private, max-age=300',
        'x-content-type-options': 'nosniff',
      });

      await pipeline(stream, res);
    } catch (error) {
      return json(res, error.status || 404, {
        ok: false,
        error: error.code || 'FILE_NOT_FOUND',
        message: error.message,
      });
    }
  }

  async destroy(req, res) {
    const storage = req.app.resolve('fs');
    const user = safeUser(req);

    const relativePath = String(req.params?.path || req.params?.['*'] || '').replace(/^\/+/, '');
    const uri = `local://local/${relativePath}`;

    try {
      await storage.remove(uri, {
        authContext: {
          userId: user.id,
          roles: user.roles,
        },
      });

      return json(res, 200, { ok: true });
    } catch (error) {
      return json(res, error.status || 500, {
        ok: false,
        error: error.code || 'DELETE_FAILED',
        message: error.message,
      });
    }
  }
}

export default UploadController;