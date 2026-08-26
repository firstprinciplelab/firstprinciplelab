'use strict';

import crypto from 'node:crypto';

const IMAGE_TYPES = new Map([
  ['image/png', 'png'],
  ['image/jpeg', 'jpg'],
  ['image/webp', 'webp'],
  ['image/gif', 'gif'],
]);

function json(res, status, payload) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

function currentUser(req) {
  const user = req.user || {};
  return {
    id: String(user.id || user._id || user.sub || 'guest'),
    roles: Array.isArray(user.roles) ? user.roles : [],
  };
}

async function readJson(req, maxBytes = 16 * 1024) {
  let size = 0;
  const chunks = [];

  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) throw new Error('JSON body too large.');
    chunks.push(chunk);
  }

  const body = Buffer.concat(chunks).toString('utf8');
  return body ? JSON.parse(body) : {};
}

export class CloudUploadController {
  async presignImage(req, res) {
    const storage = req.app.resolve('fs');
    const user = currentUser(req);

    let body;
    try {
      body = await readJson(req);
    } catch {
      return json(res, 400, { ok: false, error: 'INVALID_JSON' });
    }

    const contentType = String(body.contentType || '').toLowerCase();
    const extension = IMAGE_TYPES.get(contentType);

    if (!extension) {
      return json(res, 415, {
        ok: false,
        error: 'UNSUPPORTED_IMAGE_TYPE',
      });
    }

    const size = Number(body.size || 0);
    const maxBytes = 10 * 1024 * 1024;

    if (!Number.isFinite(size) || size <= 0 || size > maxBytes) {
      return json(res, 413, {
        ok: false,
        error: 'UPLOAD_TOO_LARGE',
        maxBytes,
      });
    }

    const id = crypto.randomUUID();

    // URI format is scheme://mount/path.
    // This example assumes config/filesystem.js has a mount named "spaces".
    // For AWS S3, use s3://s3/...
    // For GCS, use gcs://google/...
    const uri = `s3://spaces/uploads/images/${encodeURIComponent(user.id)}/${id}.${extension}`;

    try {
      const signed = await storage.presign(uri, {
        method: 'PUT',
        expiresIn: 10 * 60,
        contentType,
        headers: {
          'content-type': contentType,
        },
        authContext: {
          userId: user.id,
          roles: user.roles,
        },
      });

      return json(res, 200, {
        ok: true,
        uri,
        method: 'PUT',
        url: signed.url,
        headers: {
          ...(signed.headers || {}),
          'content-type': contentType,
        },
        expiresIn: 600,
      });
    } catch (error) {
      return json(res, error.status || 500, {
        ok: false,
        error: error.code || 'PRESIGN_FAILED',
        message: error.message,
      });
    }
  }

  async confirmImage(req, res) {
    const storage = req.app.resolve('fs');
    const user = currentUser(req);

    let body;
    try {
      body = await readJson(req);
    } catch {
      return json(res, 400, { ok: false, error: 'INVALID_JSON' });
    }

    const uri = String(body.uri || '');

    if (!uri.startsWith('s3://spaces/uploads/images/')) {
      return json(res, 400, {
        ok: false,
        error: 'INVALID_URI',
      });
    }

    try {
      const stat = await storage.stat(uri, {
        authContext: {
          userId: user.id,
          roles: user.roles,
        },
      });

      const metadata = await storage.setMetadata(uri, {
        ownerId: user.id,
        contentType: body.contentType || stat.contentType || 'application/octet-stream',
        size: stat.size ?? body.size ?? null,
        kind: 'image',
        tags: ['image', 'direct-upload'],
        customMeta: {
          originalName: body.originalName || null,
        },
        acl: {
          ownerId: user.id,
          public: false,
          grants: [],
        },
      }, {
        authContext: {
          userId: user.id,
          roles: user.roles,
        },
      });

      return json(res, 201, {
        ok: true,
        uri,
        metadata,
      });
    } catch (error) {
      return json(res, error.status || 500, {
        ok: false,
        error: error.code || 'CONFIRM_FAILED',
        message: error.message,
      });
    }
  }
}

export default CloudUploadController;