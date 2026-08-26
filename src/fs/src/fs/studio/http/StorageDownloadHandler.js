'use strict';

import { pipeline } from 'node:stream/promises';

export class StorageDownloadHandler {
  constructor(options = {}) { this.downloads = options.downloads; this.resolveUri = options.resolveUri || ((req) => req.params?.uri || req.query?.uri || req.storageUri); }
  async handle(req, res) {
    const uri = await this.resolveUri(req);
    const prepared = await this.downloads.prepare(uri, { method: req.method, headers: req.headers || {} }, { principal: req.user || null, tenantId: req.tenantId || req.tenant?.id || null, authContext: req.auth || req.user || {}, context: { requestId: req.id || req.requestId || null } });
    res.statusCode = prepared.status;
    for (const [name, value] of Object.entries(prepared.headers || {})) if (value != null) res.setHeader?.(name, value);
    if (!prepared.stream) { res.end?.(); return prepared; }
    await pipeline(prepared.stream, res);
    return prepared;
  }
}
export default StorageDownloadHandler;
