'use strict';

import { CacheDefinition } from '#cache/studio/index.js';

export default class RequestMemoCache extends CacheDefinition {
  static id = 'request-memo';
  static store = 'local';
  static scope = 'request';
  static namespace = 'request-memo';
  static keyTemplate = '{requestId}:{operation}';
  static variables = Object.freeze({
    requestId: Object.freeze({ type: 'string', required: true, maxBytes: 128, sensitive: true }),
    operation: Object.freeze({ type: 'string', required: true, maxBytes: 128 }),
  });
  static ttl = '30s';
  static l2 = false;
  static consistency = 'read-your-writes';
  static durability = 'memory-only';
  static failurePolicy = 'open';
  static cardinality = Object.freeze({ bounded: true, maximum: 100_000 });
  static sourceOfTruth = 'request-scope';

  static async load({ app, variables, signal }) {
    signal?.throwIfAborted?.();
    const resolver = app.resolve('request.memo.loader');
    return await resolver(variables.operation, { signal });
  }
}
