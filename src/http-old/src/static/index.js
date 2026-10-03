'use strict';

import path from 'node:path';
import { FileResponder, FileMetadataCache } from '../files/FileResponder.js';
import { BadRequestError, ForbiddenError, NotFoundError } from '../errors/index.js';

export function serveStatic(root, options = {}) {
  const base = path.resolve(root);
  const indexes = options.index === false ? [] : (Array.isArray(options.index) ? options.index : [options.index || 'index.html']);
  const extensions = Array.isArray(options.extensions) ? options.extensions : [];
  const fallthrough = options.fallthrough !== false;
  const responder = options.responder || new FileResponder({
    root: base,
    followSymlinks: options.followSymlinks === true,
    dotfiles: options.dotfiles || 'ignore',
    precompressed: options.precompressed === true,
    metadataCache: options.metadataCache || { maxItems: 1_024, ttlMs: 1_000 },
  });

  return async function staticMiddleware(req, res, next) {
    const method = String(req.method || 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') return next();

    let relative;
    try {
      relative = decodePath(req.path || '/');
    } catch (error) {
      return next(error);
    }

    if (relative.includes('\0')) return next(new BadRequestError('Invalid static path', { code: 'HTTP_STATIC_NULL_BYTE' }));
    relative = relative.replace(/^\/+/, '');

    const candidates = [];
    if ((req.path || '/').endsWith('/')) {
      for (const index of indexes) candidates.push(path.join(relative, index));
    } else {
      candidates.push(relative);
      for (const extension of extensions) candidates.push(`${relative}.${String(extension).replace(/^\./, '')}`);
    }

    let lastError = null;
    for (const candidate of candidates) {
      try {
        await responder.send(req, res, candidate, {
          root: base,
          precompressed: options.precompressed,
          maxAge: options.maxAge,
          immutable: options.immutable,
          cacheControl: options.cacheControl,
          etag: options.etag,
          lastModified: options.lastModified,
          acceptRanges: options.acceptRanges,
          followSymlinks: options.followSymlinks,
          headers: options.setHeaders
            ? async ({ stat, path: filePath }) => {
                const headers = Object.create(null);
                const shim = { setHeader(name, value) { headers[name] = value; } };
                await options.setHeaders(shim, filePath, stat);
                return headers;
              }
            : options.headers,
        });
        return;
      } catch (error) {
        lastError = error;
        if (!(error instanceof NotFoundError)) break;
      }
    }

    if (fallthrough && (lastError instanceof NotFoundError || (lastError instanceof ForbiddenError && options.dotfiles !== 'deny'))) {
      return next();
    }
    return next(lastError || new NotFoundError('Static file not found'));
  };
}

function decodePath(value) {
  try { return decodeURIComponent(value); }
  catch (cause) { throw new BadRequestError('Malformed URL encoding', { code: 'HTTP_MALFORMED_PATH_ENCODING', cause }); }
}

export { FileResponder, FileMetadataCache };
