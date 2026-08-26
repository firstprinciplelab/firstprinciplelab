'use strict';

import { array, parseBytes, safeError } from '../support/index.js';

export class IntegrityScanner {
  constructor(options = {}) {
    this.engineResolver = options.engineResolver || (() => options.engine || null);
    this.integrity = options.integrity;
    this.maxObjects = Number(options.maxObjects || 10_000);
    this.maxBytes = parseBytes(options.maxBytes, 0);
  }

  async scan(uri, options = {}) {
    if (uri && typeof uri === 'object' && !Array.isArray(uri)) { options = uri; uri = options.uri || null; }
    const engine = this.engineResolver();
    if (!engine) throw new Error('RNFS engine is required for integrity scanning.');
    const queue = [];
    if (uri) queue.push(uri);
    else if (engine.search) {
      const page = await engine.search(options.filter || {}, { limit: options.limit || options.maxObjects || this.maxObjects }, options.context || {});
      for (const record of array(page?.items || page?.records || page)) if (record?.uri) queue.push(record.uri);
    }
    if (!queue.length) return { ok: true, root: uri, checked: 0, checkedBytes: 0, failures: 0, results: [], truncated: false };
    const results = [];
    let checkedBytes = 0;
    while (queue.length && results.length < (options.maxObjects || this.maxObjects)) {
      if (options.signal?.aborted) throw options.signal.reason;
      const current = queue.shift();
      let listing;
      try { listing = await engine.list(current, { limit: options.pageSize || 500, recursive: false }, options.context || {}); }
      catch (error) {
        try {
          const metadata = await engine.getMetadata?.(current, {}, options.context || {});
          const expected = metadata?.sha256 || metadata?.checksum || metadata?.integrity?.digest || null;
          const actual = await this.integrity.hashUri(engine, current, { signal: options.signal, context: options.context });
          checkedBytes += actual.bytes;
          const verification = expected ? this.integrity.verify(actual, expected, { throw: false }) : { ok: null, expected: null, actual: actual.digest, algorithm: actual.algorithm };
          results.push({ uri: current, bytes: actual.bytes, expected, actual: actual.digest, ok: verification.ok, metadataMissingDigest: !expected });
          if (this.maxBytes > 0 && checkedBytes >= this.maxBytes) break;
          continue;
        } catch (inner) {
          results.push({ uri: current, ok: false, error: safeError(inner), listingError: safeError(error) });
          continue;
        }
      }
      const entries = array(listing?.items || listing?.entries || listing?.objects || listing);
      for (const entry of entries) {
        const child = entry.uri || entry.url || entry.path || entry.key || entry.name;
        if (!child) continue;
        if (entry.type === 'directory' || entry.directory === true || entry.prefix === true) queue.push(child.includes('://') ? child : joinUri(current, child));
        else queue.push(child.includes('://') ? child : joinUri(current, child));
      }
      if (!entries.length && current !== uri) {
        try {
          const actual = await this.integrity.hashUri(engine, current, { signal: options.signal, context: options.context });
          results.push({ uri: current, bytes: actual.bytes, actual: actual.digest, ok: null, metadataMissingDigest: true });
          checkedBytes += actual.bytes;
        } catch (error) { results.push({ uri: current, ok: false, error: safeError(error) }); }
      }
    }
    const failures = results.filter((item) => item.ok === false || item.error);
    return { ok: failures.length === 0, root: uri, checked: results.length, checkedBytes, failures: failures.length, results, truncated: queue.length > 0 };
  }
}
function joinUri(parent, child) { const base = String(parent).replace(/\/+$/, ''); return `${base}/${String(child).replace(/^\/+/, '')}`; }
export default IntegrityScanner;
