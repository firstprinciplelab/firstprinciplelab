import path from 'node:path';
import { createHash } from 'node:crypto';
import UploadMediaRequest from '../Http/Requests/UploadMediaRequest.js';
function safeSegment(value) { return String(value || '').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'unassigned'; }
export class MediaStorageService {
  constructor(storage, options = {}) {
    if (!storage?.disk) throw new TypeError('MediaStorageService requires the RawNode storage manager.');
    this.storage = storage;
    this.disk = storage.disk(options.disk || 'public');
    this.publicUrl = String(options.publicUrl || '/assets/images').replace(/\/$/, '');
    this.request = options.request || new UploadMediaRequest({ maxBytes: options.maxBytes });
  }
  objectPath(productId, filename) { return `products/${safeSegment(productId)}/${path.basename(filename)}`; }
  browserUrl(objectPath) { return `${this.publicUrl}/${String(objectPath).replace(/^\/+/, '')}`; }
  async upload(input, context = {}) {
    const valid = this.request.validate(input);
    const objectPath = this.objectPath(valid.productId, valid.filename);
    const result = await this.disk.put(objectPath, valid.stream, {
      contentLength: valid.contentLength,
      contentType: valid.contentType,
      ownerId: context.userId,
      tenantId: context.tenantId,
      metadata: { productId: valid.productId, originalName: valid.filename, uploadedBy: context.userId, synthetic: valid.synthetic === true },
      tags: ['media', safeSegment(valid.productId)],
      ifNoneMatch: valid.ifNoneMatch,
    }, { correlationId: context.correlationId, requestId: context.requestId, tenantId: context.tenantId, authContext: { userId: context.userId, roles: context.roles || [] } });
    return { objectPath, url: this.browserUrl(objectPath), sha256: result.hashes.sha256, metadata: result.metadata };
  }
  async list(productId, options = {}, context = {}) {
    const page = await this.disk.list(`products/${safeSegment(productId)}`, { limit: Math.min(100, Number(options.limit) || 20), cursor: options.cursor }, context);
    return { ...page, items: page.items.map((item) => ({ ...item, url: this.browserUrl(item.path.replace(/^\/+/, '')) })) };
  }
  async open(objectPath, options = {}, context = {}) {
    const stat = await this.disk.stat(objectPath, options, context);
    const stream = await this.disk.read(objectPath, options, context);
    return { stream, stat };
  }
  async remove(objectPath, context = {}) { return this.disk.delete(objectPath, {}, context); }
  async seedProducts(faker, count = 8, context = {}) {
    const created = [];
    for await (const product of faker.stream('commerce.product', { count, highWaterMark: 2, budgetMs: 1, maxPerSlice: 2 })) {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"><rect width="100%" height="100%" fill="#eef2ff"/><text x="32" y="240" font-family="sans-serif" font-size="24">${escapeXml(product.name)}</text></svg>`;
      const filename = `${product.id}.svg`;
      created.push(await this.upload({ productId: product.id, filename, contentType: 'image/svg+xml', contentLength: Buffer.byteLength(svg), stream: svg, synthetic: true }, context));
    }
    return created;
  }
}
function escapeXml(value) { return String(value).replace(/[&<>"']/g, (char) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&apos;' })[char]); }
export default MediaStorageService;
