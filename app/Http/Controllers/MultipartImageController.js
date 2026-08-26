'use strict';

import crypto from 'node:crypto';
import { createReadStream } from 'node:fs';
import { parseMultipartSmall } from '#app/Support/Http/MultipartSmallParser.js';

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

export class MultipartImageController {
  async store(req, res) {
    const storage = req.app.resolve('fs');

    let parsed;

    try {
      parsed = await parseMultipartSmall(req, {
        maxBytes: 8 * 1024 * 1024,
      });

      const file = parsed.files.find((entry) => entry.field === 'image');

      if (!file) {
        return json(res, 422, {
          ok: false,
          error: 'IMAGE_REQUIRED',
        });
      }

      const extension = IMAGE_TYPES.get(file.contentType);
      if (!extension) {
        return json(res, 415, {
          ok: false,
          error: 'UNSUPPORTED_IMAGE_TYPE',
        });
      }

      const userId = String(req.user?.id || req.user?._id || 'guest');
      const id = crypto.randomUUID();
      const uri = `local://local/uploads/multipart/${encodeURIComponent(userId)}/${id}.${extension}`;

      const result = await storage.write(uri, createReadStream(file.tempPath), {
        contentType: file.contentType,
        maxBytes: 8 * 1024 * 1024,
        authContext: {
          userId,
          roles: req.user?.roles || [],
        },
        metadata: {
          ownerId: userId,
          originalName: file.originalName,
          title: parsed.fields.title || null,
          kind: 'multipart-image',
          tags: ['multipart', 'image'],
        },
      });

      return json(res, 201, {
        ok: true,
        uri,
        url: `/files/uploads/multipart/${encodeURIComponent(userId)}/${id}.${extension}`,
        size: result.metadata?.size ?? null,
        sha256: result.hashes?.sha256 ?? null,
      });
    } catch (error) {
      return json(res, error.status || 500, {
        ok: false,
        error: error.code || 'MULTIPART_UPLOAD_FAILED',
        message: error.message,
      });
    } finally {
      await parsed?.cleanup?.();
    }
  }
}

export default MultipartImageController;