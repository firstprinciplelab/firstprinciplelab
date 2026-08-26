'use strict';

export default {
  profile: 'production',
  collection: 'editor_documents',
  operationsCollection: 'editor_operations',
  revisionsCollection: 'editor_revisions',
  outboxCollection: 'editor_outbox',
  database: process.env.EDITOR_DATABASE || process.env.MONGO_DATABASE,
  routes: { enabled: false },
  cache: { enabled: true, ttlMs: 30_000, prefix: 'rawnode:editor:' },
  realtime: {
    enabled: true,
    roomPrefix: 'editor:',
    presence: true,
    requireMembershipForMutations: true,
    joinCreatesDocument: false,
  },
  security: {
    requireAuthentication: true,
    defaultAuthorization: 'deny',
    allowRawHtml: false,
    allowDataImages: false,
    tenancy: { enabled: false, required: false },
    rateLimit: { enabled: true, max: 300, windowMs: 60_000 },
  },
  revisions: { enabled: true, snapshotEvery: 1, integrityChain: true, retentionDays: 365 },
  outbox: { enabled: true, worker: true, dispatchImmediate: true, batchSize: 100 },
  schema: { version: 1, unknownBlockPolicy: 'preserve', freezeAfterBoot: true },
};
