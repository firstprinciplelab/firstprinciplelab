'use strict';

const production = process.env.NODE_ENV === 'production' || process.env.APP_ENV === 'production';

export default Object.freeze({
  enabled: true,
  strict: production,
  eager: false,

  paths: Object.freeze({
    definitions: 'app/Payments',
    receiptDefinitions: 'app/Payments/Receipts',
    policies: 'app/Payments/Policies',
    listeners: 'app/Listeners',
    views: 'resources/views/payment',
    stories: 'resources/payment/stories',
    previews: 'storage/framework/payment/previews',
    receipts: 'storage/framework/payment/receipts',
    approvals: 'storage/app/private/payment/approvals',
    snapshots: 'tests/Payment/__snapshots__',
    manifest: 'storage/framework/payment/manifest.json',
    tests: 'tests/Payment',
  }),

  discovery: Object.freeze({ discoverOnBoot: !production }),
  rendering: Object.freeze({ namespace: 'payment' }),

  receipts: Object.freeze({
    driver: production ? 'rawmongo' : 'filesystem',
    collection: 'payment_receipts',
    numberPrefix: 'RN',
    merchant: Object.freeze({
      name: process.env.APP_NAME || 'RawNode',
      email: process.env.MAIL_FROM_ADDRESS || undefined,
      website: process.env.APP_URL || undefined,
    }),
    integrity: Object.freeze({
      algorithm: production ? 'hmac-sha256' : 'sha256',
      key: process.env.PAYMENT_RECEIPT_INTEGRITY_KEY || undefined,
      keyId: process.env.PAYMENT_RECEIPT_INTEGRITY_KEY_ID || undefined,
    }),
  }),

  approvals: Object.freeze({
    driver: production ? 'rawmongo' : 'memory',
    collection: 'payment_operation_approvals',
    ttlMs: 15 * 60_000,
  }),

  cli: Object.freeze({
    mutationsEnabled: false,
    liveEnabled: false,
    allowedOperations: Object.freeze([]),
    allowedProviders: Object.freeze([]),
    allowedEnvironments: Object.freeze(production
      ? ['production']
      : ['sandbox', 'test', 'development']),
    requireReason: true,
    requireIdempotency: true,
    requireApproval: production,
    requireDistributedLock: production,
    requireAudit: true,
    maximumAmountMinor: Number.MAX_SAFE_INTEGER,
    lockTtlMs: 60_000,
  }),

  server: Object.freeze({
    host: '127.0.0.1',
    port: 0,
    requireToken: true,
  }),

  limits: Object.freeze({
    maxVariableBytes: 2 * 1024 * 1024,
    maxHtmlBytes: 1024 * 1024,
    maxTextBytes: 256 * 1024,
    renderTimeoutMs: 10_000,
    maximumAmountMinor: Number.MAX_SAFE_INTEGER,
    timelineItems: 1_000,
  }),
});
