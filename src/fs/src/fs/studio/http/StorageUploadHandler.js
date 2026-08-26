'use strict';

export class StorageUploadHandler {
  constructor(options = {}) { this.uploads = options.uploads; this.resolveDefinition = options.resolveDefinition || ((req) => req.params?.definition || req.query?.definition); }
  async handle(req, res) {
    const definition = await this.resolveDefinition(req);
    const result = await this.uploads.admit(definition, req, { filename: req.headers?.['x-file-name'] || req.query?.filename, contentType: req.headers?.['content-type'], contentLength: Number(req.headers?.['content-length']) || undefined, expectedSha256: req.headers?.['x-content-sha256'], tenantId: req.tenantId || req.tenant?.id || null, actorId: req.user?.id || null, correlationId: req.id || req.requestId || null, context: { authContext: req.auth || req.user || {}, requestId: req.id || null } });
    res.statusCode = 201;
    res.setHeader?.('content-type', 'application/json; charset=utf-8');
    res.end?.(`${JSON.stringify(result)}\n`);
    return result;
  }
}
export default StorageUploadHandler;
