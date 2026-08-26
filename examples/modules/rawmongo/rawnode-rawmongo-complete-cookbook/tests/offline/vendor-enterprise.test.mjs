'use strict';

// The current RawMongo source ships these invariant tests. Importing them under
// the cookbook package verifies the exact vendored source and the cookbook's
// application import map together.
await import('../../vendor/rawmongo/tests/contract/public-compatibility.test.mjs');
await import('../../vendor/rawmongo/tests/enterprise/audit-outbox.test.mjs');
await import('../../vendor/rawmongo/tests/enterprise/console-control-plane.test.mjs');
await import('../../vendor/rawmongo/tests/enterprise/core-invariants.test.mjs');
await import('../../vendor/rawmongo/tests/enterprise/lifecycle.test.mjs');
await import('../../vendor/rawmongo/tests/enterprise/migration-studio.test.mjs');
await import('../../vendor/rawmongo/tests/enterprise/observability.test.mjs');
await import('../../vendor/rawmongo/tests/enterprise/orm-enterprise.test.mjs');
await import('../../vendor/rawmongo/tests/enterprise/protocol-executor.test.mjs');
await import('../../vendor/rawmongo/tests/enterprise/provider.test.mjs');
await import('../../vendor/rawmongo/tests/enterprise/type-generator.test.mjs');
