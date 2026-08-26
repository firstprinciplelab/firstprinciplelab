# Complete Multi-Tenant Commerce Platform

This reference application demonstrates tenant-scoped products, inventory, orders, order items, optimistic versions, Unit of Work transactions, domain events, a transactional outbox, tamper-evident audit records, field protection, idempotency, and tenant-safe repositories.

## Topology requirements

The offline test path uses `MemoryMongoClient`, whose test session implements the transaction callback contract. A production deployment must use a replica set or sharded cluster for multi-document transactions. Standalone MongoDB must not be treated as transaction-capable.

## Run

```bash
node applications/multi-tenant-commerce/src/index.js
node --test applications/multi-tenant-commerce/tests/*.test.mjs
```

## Cleanup

The application owns and closes its client. Production outbox and audit collections are retained according to policy; the migration rollback removes only application collections when explicitly run.
