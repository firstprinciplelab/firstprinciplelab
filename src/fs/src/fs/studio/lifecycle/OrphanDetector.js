'use strict';

export class OrphanDetector {
  constructor(options = {}) {
    this.engineResolver = options.engineResolver || (() => options.engine || null);
  }

  async scan(options = {}) {
    const engine = this.engineResolver();
    const mount = options.mount || options.disk || null;
    const rootUri = options.uri || (mount ? `${mount}://${mount}/` : null);
    if (!rootUri) return { ok: false, error: 'mount or uri is required', items: [] };
    const metadataResult = await engine.search({ mount }, { limit: options.limit || 10000 }, options.context || {});
    const metadata = Array.isArray(metadataResult) ? metadataResult : metadataResult?.items || [];
    const known = new Set(metadata.map((item) => item.uri));
    const found = [];
    let cursor = null;
    do {
      const page = await engine.list(rootUri, { recursive: true, limit: Math.min(1000, options.pageSize || 500), cursor }, options.context || {});
      const items = Array.isArray(page) ? page : page?.items || [];
      for (const item of items) {
        const uri = item.uri || (item.path ? `${mount}://${mount}/${String(item.path).replace(/^\/+/, '')}` : null);
        if (uri && !known.has(uri) && item.type !== 'directory') found.push({ uri, size: item.size || null, modifiedAt: item.modifiedAt || item.mtime || null });
        if (found.length >= (options.maxResults || 5000)) break;
      }
      cursor = page?.nextCursor || page?.cursor?.next || null;
      if (found.length >= (options.maxResults || 5000)) break;
    } while (cursor);
    return { ok: true, mount, metadataRecords: metadata.length, orphaned: found.length, items: found };
  }
}

export default OrphanDetector;
