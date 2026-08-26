'use strict';

// Aggregate the three complete application suites into the cookbook's offline gate.
await import('../../applications/article-platform/tests/article-platform.test.mjs');
await import('../../applications/multi-tenant-commerce/tests/commerce-platform.test.mjs');
await import('../../applications/enterprise-operations/tests/enterprise-operations.test.mjs');
