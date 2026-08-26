'use strict';

import StorageDownloadHandler from './StorageDownloadHandler.js';
import StorageUploadHandler from './StorageUploadHandler.js';

export class StorageRouteRegistrar {
  constructor(options = {}) { this.studio = options.studio; this.prefix = options.prefix || '/storage'; this.middleware = options.middleware || []; }
  register(router) {
    if (!router) return { ok: false, reason: 'router unavailable' };
    const download = new StorageDownloadHandler({ downloads: this.studio.downloads, resolveUri: (req) => decodeURIComponent(req.params?.uri || '') });
    const upload = new StorageUploadHandler({ uploads: this.studio.uploads });
    const routes = [];
    if (typeof router.get === 'function') { routes.push(router.get(`${this.prefix}/download/:uri`, (req, res) => download.handle(req, res))); }
    if (typeof router.post === 'function') { routes.push(router.post(`${this.prefix}/upload/:definition`, (req, res) => upload.handle(req, res))); }
    return { ok: true, routes: routes.length, handlers: { download, upload } };
  }
}
export default StorageRouteRegistrar;
