# Final Acceptance Matrix

The matrix is intentionally honest: topology-gated items are not converted into passes when no MongoDB deployment is configured. “Qualified” identifies packaging/type claims constrained by source gaps retained in the uploaded bundles.

## Summary

| Status | Count |
|---|---|
| Met (local reproducible evidence only) | 2 |
| Met (offline/source-verified) | 99 |
| Met for cookbook artifacts | 2 |
| Met offline; live behavior still requires integration gates | 1 |
| Qualified | 3 |
| Source-verified and contract-tested | 5 |
| Topology-gated | 21 |

## All 133 criteria

| # | Criterion | Status | Evidence | Note |
|---|---|---|---|---|
| 1 | The latest RawMongo source was audited. | Met (offline/source-verified) | docs/SOURCE_AUDIT.md; docs/ENVIRONMENT_REFERENCE.md | Implemented or documented with the stated evidence. |
| 2 | The latest BSON source was audited. | Met (offline/source-verified) | docs/SOURCE_AUDIT.md; docs/ENVIRONMENT_REFERENCE.md | Implemented or documented with the stated evidence. |
| 3 | Canonical and compatibility implementations are separated. | Met (offline/source-verified) | docs/SOURCE_AUDIT.md; docs/ENVIRONMENT_REFERENCE.md | Implemented or documented with the stated evidence. |
| 4 | Every public RawMongo export is mapped. | Met (offline/source-verified) | docs/SOURCE_AUDIT.md; docs/ENVIRONMENT_REFERENCE.md | Implemented or documented with the stated evidence. |
| 5 | Every public BSON export is mapped. | Met (offline/source-verified) | docs/SOURCE_AUDIT.md; docs/ENVIRONMENT_REFERENCE.md | Implemented or documented with the stated evidence. |
| 6 | Every service binding is documented. | Met (offline/source-verified) | docs/SOURCE_AUDIT.md; docs/ENVIRONMENT_REFERENCE.md | Implemented or documented with the stated evidence. |
| 7 | Every application helper is verified. | Met (offline/source-verified) | docs/SOURCE_AUDIT.md; docs/ENVIRONMENT_REFERENCE.md | Implemented or documented with the stated evidence. |
| 8 | Configuration ownership is explained. | Met (offline/source-verified) | docs/SOURCE_AUDIT.md; docs/ENVIRONMENT_REFERENCE.md | Implemented or documented with the stated evidence. |
| 9 | Every supplied environment key is audited. | Met (offline/source-verified) | docs/SOURCE_AUDIT.md; docs/ENVIRONMENT_REFERENCE.md | Implemented or documented with the stated evidence. |
| 10 | Missing production keys are identified. | Met (offline/source-verified) | docs/SOURCE_AUDIT.md; docs/ENVIRONMENT_REFERENCE.md | Implemented or documented with the stated evidence. |
| 11 | A 60-second connection example works. | Topology-gated | tests/integration; docs/TOPOLOGY_MATRIX.md | Integration suite or structured skip; live URI/topology required. |
| 12 | BSON primitives are demonstrated. | Met (offline/source-verified) | examples/001–019; tests/offline/failure-injection.test.mjs | Implemented or documented with the stated evidence. |
| 13 | EJSON is demonstrated. | Met (offline/source-verified) | examples/001–019; tests/offline/failure-injection.test.mjs | Implemented or documented with the stated evidence. |
| 14 | BSON budgets are demonstrated. | Met (offline/source-verified) | examples/001–019; tests/offline/failure-injection.test.mjs | Implemented or documented with the stated evidence. |
| 15 | BSON streaming is demonstrated. | Met (offline/source-verified) | examples/001–019; tests/offline/failure-injection.test.mjs | Implemented or documented with the stated evidence. |
| 16 | RawMongo BSON integration is demonstrated. | Met (offline/source-verified) | examples/001–019; tests/offline/failure-injection.test.mjs | Implemented or documented with the stated evidence. |
| 17 | URI parsing is demonstrated. | Met (offline/source-verified) | examples/001–019; tests/offline/failure-injection.test.mjs | Implemented or documented with the stated evidence. |
| 18 | URI redaction is demonstrated. | Met (offline/source-verified) | examples/001–019; tests/offline/failure-injection.test.mjs | Implemented or documented with the stated evidence. |
| 19 | Authentication is demonstrated. | Topology-gated | tests/integration; docs/TOPOLOGY_MATRIX.md | Integration suite or structured skip; live URI/topology required. |
| 20 | TLS is demonstrated. | Topology-gated | tests/integration; docs/TOPOLOGY_MATRIX.md | Integration suite or structured skip; live URI/topology required. |
| 21 | Pool behavior is demonstrated. | Met (offline/source-verified) | examples/001–019; tests/offline/failure-injection.test.mjs | Implemented or documented with the stated evidence. |
| 22 | Pool capacity failure is demonstrated. | Topology-gated | tests/integration; docs/TOPOLOGY_MATRIX.md | Integration suite or structured skip; live URI/topology required. |
| 23 | Topology selection is demonstrated. | Topology-gated | tests/integration; docs/TOPOLOGY_MATRIX.md | Integration suite or structured skip; live URI/topology required. |
| 24 | Read preference is demonstrated. | Topology-gated | tests/integration; docs/TOPOLOGY_MATRIX.md | Integration suite or structured skip; live URI/topology required. |
| 25 | Operation context is demonstrated. | Met (offline/source-verified) | examples/001–019; tests/offline/failure-injection.test.mjs | Implemented or documented with the stated evidence. |
| 26 | Deadline propagation is demonstrated. | Met (offline/source-verified) | examples/001–019; tests/offline/failure-injection.test.mjs | Implemented or documented with the stated evidence. |
| 27 | Cancellation is demonstrated. | Met (offline/source-verified) | examples/001–019; tests/offline/failure-injection.test.mjs | Implemented or documented with the stated evidence. |
| 28 | Every delivery state is explained. | Met (offline/source-verified) | examples/001–019; tests/offline/failure-injection.test.mjs | Implemented or documented with the stated evidence. |
| 29 | Retry safety is demonstrated. | Met (offline/source-verified) | examples/001–019; tests/offline/failure-injection.test.mjs | Implemented or documented with the stated evidence. |
| 30 | Ambiguous writes are not blindly retried. | Met (offline/source-verified) | examples/001–019; tests/offline/failure-injection.test.mjs | Implemented or documented with the stated evidence. |
| 31 | CRUD operations are demonstrated. | Met (offline/source-verified) | examples/020–042 | Implemented or documented with the stated evidence. |
| 32 | Write results are normalized correctly. | Met (offline/source-verified) | examples/020–042 | Implemented or documented with the stated evidence. |
| 33 | Cursors are demonstrated. | Met (offline/source-verified) | examples/020–042 | Implemented or documented with the stated evidence. |
| 34 | Cursor cleanup is demonstrated. | Met (offline/source-verified) | examples/020–042 | Implemented or documented with the stated evidence. |
| 35 | Unbounded cursor materialization is discouraged. | Met (offline/source-verified) | examples/020–042 | Implemented or documented with the stated evidence. |
| 36 | Cursor pagination is demonstrated. | Met (offline/source-verified) | examples/020–042 | Implemented or documented with the stated evidence. |
| 37 | Aggregation is demonstrated. | Met (offline/source-verified) | examples/020–042 | Implemented or documented with the stated evidence. |
| 38 | Bulk writes are demonstrated. | Topology-gated | tests/integration; docs/TOPOLOGY_MATRIX.md | Integration suite or structured skip; live URI/topology required. |
| 39 | Index management is demonstrated. | Met (offline/source-verified) | examples/020–042 | Implemented or documented with the stated evidence. |
| 40 | Query-plan validation is demonstrated. | Met (offline/source-verified) | examples/020–042 | Implemented or documented with the stated evidence. |
| 41 | Sessions are demonstrated. | Met (offline/source-verified) | examples/020–042 | Implemented or documented with the stated evidence. |
| 42 | Transactions are replica-set gated. | Topology-gated | tests/integration; docs/TOPOLOGY_MATRIX.md | Integration suite or structured skip; live URI/topology required. |
| 43 | Transaction retry behavior is demonstrated. | Topology-gated | tests/integration; docs/TOPOLOGY_MATRIX.md | Integration suite or structured skip; live URI/topology required. |
| 44 | Change streams are topology gated. | Topology-gated | tests/integration; docs/TOPOLOGY_MATRIX.md | Integration suite or structured skip; live URI/topology required. |
| 45 | Resume tokens are demonstrated. | Topology-gated | tests/integration; docs/TOPOLOGY_MATRIX.md | Integration suite or structured skip; live URI/topology required. |
| 46 | GridFS upload is streamed. | Topology-gated | tests/integration; docs/TOPOLOGY_MATRIX.md | Integration suite or structured skip; live URI/topology required. |
| 47 | GridFS download is streamed. | Topology-gated | tests/integration; docs/TOPOLOGY_MATRIX.md | Integration suite or structured skip; live URI/topology required. |
| 48 | GridFS cleanup is demonstrated. | Topology-gated | tests/integration; docs/TOPOLOGY_MATRIX.md | Integration suite or structured skip; live URI/topology required. |
| 49 | Models are demonstrated. | Met (offline/source-verified) | examples/043–070; applications tests | Implemented or documented with the stated evidence. |
| 50 | Model persistence is demonstrated. | Met (offline/source-verified) | examples/043–070; applications tests | Implemented or documented with the stated evidence. |
| 51 | Casts and defaults are demonstrated. | Met (offline/source-verified) | examples/043–070; applications tests | Implemented or documented with the stated evidence. |
| 52 | Hooks are demonstrated. | Met (offline/source-verified) | examples/043–070; applications tests | Implemented or documented with the stated evidence. |
| 53 | Virtuals are demonstrated. | Met (offline/source-verified) | examples/043–070; applications tests | Implemented or documented with the stated evidence. |
| 54 | Mass assignment is protected. | Met (offline/source-verified) | examples/043–070; applications tests | Implemented or documented with the stated evidence. |
| 55 | Dirty tracking is demonstrated. | Met (offline/source-verified) | examples/043–070; applications tests | Implemented or documented with the stated evidence. |
| 56 | Atomic model updates are demonstrated. | Met (offline/source-verified) | examples/043–070; applications tests | Implemented or documented with the stated evidence. |
| 57 | QueryBuilder is demonstrated. | Met (offline/source-verified) | examples/043–070; applications tests | Implemented or documented with the stated evidence. |
| 58 | Query scopes are demonstrated. | Met (offline/source-verified) | examples/043–070; applications tests | Implemented or documented with the stated evidence. |
| 59 | Query macros are demonstrated. | Met (offline/source-verified) | examples/043–070; applications tests | Implemented or documented with the stated evidence. |
| 60 | Query cache behavior is demonstrated. | Met (offline/source-verified) | examples/043–070; applications tests | Implemented or documented with the stated evidence. |
| 61 | Relationships are demonstrated. | Met (offline/source-verified) | examples/043–070; applications tests | Implemented or documented with the stated evidence. |
| 62 | N+1 avoidance is demonstrated. | Met (offline/source-verified) | examples/043–070; applications tests | Implemented or documented with the stated evidence. |
| 63 | Repositories are demonstrated. | Met (offline/source-verified) | examples/043–070; applications tests | Implemented or documented with the stated evidence. |
| 64 | Tenant repositories are demonstrated. | Met (offline/source-verified) | examples/043–070; applications tests | Implemented or documented with the stated evidence. |
| 65 | Tenant context is demonstrated. | Met (offline/source-verified) | examples/043–070; applications tests | Implemented or documented with the stated evidence. |
| 66 | Cross-tenant access is tested. | Met (offline/source-verified) | examples/043–070; applications tests | Implemented or documented with the stated evidence. |
| 67 | Factories are demonstrated. | Met (offline/source-verified) | examples/043–070; applications tests | Implemented or documented with the stated evidence. |
| 68 | Faker remains optional. | Met (offline/source-verified) | examples/043–070; applications tests | Implemented or documented with the stated evidence. |
| 69 | Native validation remains authoritative. | Met (offline/source-verified) | examples/043–070; applications tests | Implemented or documented with the stated evidence. |
| 70 | RawNode Validator integration is demonstrated. | Met (offline/source-verified) | examples/043–070; applications tests | Implemented or documented with the stated evidence. |
| 71 | Unit of Work is demonstrated. | Met (offline/source-verified) | examples/071–074; applications/multi-tenant-commerce | Implemented or documented with the stated evidence. |
| 72 | Identity-map behavior is demonstrated. | Met (offline/source-verified) | examples/071–074; applications/multi-tenant-commerce | Implemented or documented with the stated evidence. |
| 73 | Domain events are demonstrated. | Met (offline/source-verified) | examples/071–074; applications/multi-tenant-commerce | Implemented or documented with the stated evidence. |
| 74 | Audit is demonstrated. | Met (offline/source-verified) | examples/071–074; applications/multi-tenant-commerce | Implemented or documented with the stated evidence. |
| 75 | Transactional outbox is demonstrated. | Met (offline/source-verified) | examples/071–074; applications/multi-tenant-commerce | Implemented or documented with the stated evidence. |
| 76 | Desired-state schemas are demonstrated. | Met (offline/source-verified) | examples/075–083; database/migrations | Implemented or documented with the stated evidence. |
| 77 | Schema inspection is demonstrated. | Met (offline/source-verified) | examples/075–083; database/migrations | Implemented or documented with the stated evidence. |
| 78 | Schema planning is demonstrated. | Met (offline/source-verified) | examples/075–083; database/migrations | Implemented or documented with the stated evidence. |
| 79 | Guarded synchronization is demonstrated. | Met (offline/source-verified) | examples/075–083; database/migrations | Implemented or documented with the stated evidence. |
| 80 | Migration generation is demonstrated. | Met (offline/source-verified) | examples/075–083; database/migrations | Implemented or documented with the stated evidence. |
| 81 | Migration execution is demonstrated. | Met (offline/source-verified) | examples/075–083; database/migrations | Implemented or documented with the stated evidence. |
| 82 | Migration rollback is demonstrated. | Met (offline/source-verified) | examples/075–083; database/migrations | Implemented or documented with the stated evidence. |
| 83 | Migration checksums are validated. | Met (offline/source-verified) | examples/075–083; database/migrations | Implemented or documented with the stated evidence. |
| 84 | Fenced migration ownership is demonstrated. | Met (offline/source-verified) | examples/075–083; database/migrations | Implemented or documented with the stated evidence. |
| 85 | RawMongo Doctor is documented. | Met (offline/source-verified) | examples/084–088; tests/offline | Implemented or documented with the stated evidence. |
| 86 | Metrics are demonstrated. | Met (offline/source-verified) | examples/084–088; tests/offline | Implemented or documented with the stated evidence. |
| 87 | Health and readiness are distinguished. | Met (offline/source-verified) | examples/084–088; tests/offline | Implemented or documented with the stated evidence. |
| 88 | Structured errors are mapped. | Met (offline/source-verified) | examples/084–088; tests/offline | Implemented or documented with the stated evidence. |
| 89 | Extension registries are demonstrated. | Met (offline/source-verified) | examples/084–088; tests/offline | Implemented or documented with the stated evidence. |
| 90 | Production registries freeze. | Met (offline/source-verified) | examples/084–088; tests/offline | Implemented or documented with the stated evidence. |
| 91 | Data Studio installation is demonstrated. | Met (offline/source-verified) | examples/089–098; docs/KNOWN_SOURCE_GAPS.md | Implemented or documented with the stated evidence. |
| 92 | Data Studio contracts are demonstrated. | Met (offline/source-verified) | examples/089–098; docs/KNOWN_SOURCE_GAPS.md | Implemented or documented with the stated evidence. |
| 93 | Relation graphs are demonstrated. | Met (offline/source-verified) | examples/089–098; docs/KNOWN_SOURCE_GAPS.md | Implemented or documented with the stated evidence. |
| 94 | Schema drift is demonstrated. | Met (offline/source-verified) | examples/089–098; docs/KNOWN_SOURCE_GAPS.md | Implemented or documented with the stated evidence. |
| 95 | Index coverage is demonstrated. | Met (offline/source-verified) | examples/089–098; docs/KNOWN_SOURCE_GAPS.md | Implemented or documented with the stated evidence. |
| 96 | Query analysis is demonstrated. | Met (offline/source-verified) | examples/089–098; docs/KNOWN_SOURCE_GAPS.md | Implemented or documented with the stated evidence. |
| 97 | Seed safety is demonstrated. | Met (offline/source-verified) | examples/089–098; docs/KNOWN_SOURCE_GAPS.md | Implemented or documented with the stated evidence. |
| 98 | Stories and snapshots are demonstrated. | Met (offline/source-verified) | examples/089–098; docs/KNOWN_SOURCE_GAPS.md | Implemented or documented with the stated evidence. |
| 99 | Data manifests are demonstrated. | Topology-gated | tests/integration; docs/TOPOLOGY_MATRIX.md | Integration suite or structured skip; live URI/topology required. |
| 100 | Current Console commands are exact. | Source-verified and contract-tested | docs/COMMAND_REFERENCE.md; source-audit command descriptors | Implemented or documented with the stated evidence. |
| 101 | Destructive commands require explicit intent. | Source-verified and contract-tested | docs/COMMAND_REFERENCE.md; source-audit command descriptors | Implemented or documented with the stated evidence. |
| 102 | Finite commands start no network listener. | Source-verified and contract-tested | docs/COMMAND_REFERENCE.md; source-audit command descriptors | Implemented or documented with the stated evidence. |
| 103 | Finite commands start no background worker. | Source-verified and contract-tested | docs/COMMAND_REFERENCE.md; source-audit command descriptors | Implemented or documented with the stated evidence. |
| 104 | Machine-readable output remains valid JSON. | Source-verified and contract-tested | docs/COMMAND_REFERENCE.md; source-audit command descriptors | Implemented or documented with the stated evidence. |
| 105 | Memory testing APIs are demonstrated. | Met (offline/source-verified) | tests/offline; tests/integration; docs/FAILURE_INJECTION.md | Implemented or documented with the stated evidence. |
| 106 | Live MongoDB tests are environment-gated. | Topology-gated | tests/integration; docs/TOPOLOGY_MATRIX.md | Integration suite or structured skip; live URI/topology required. |
| 107 | Standalone and replica-set capabilities are separated. | Topology-gated | tests/integration; docs/TOPOLOGY_MATRIX.md | Integration suite or structured skip; live URI/topology required. |
| 108 | TLS tests are environment-gated. | Topology-gated | tests/integration; docs/TOPOLOGY_MATRIX.md | Integration suite or structured skip; live URI/topology required. |
| 109 | Authentication tests are environment-gated. | Topology-gated | tests/integration; docs/TOPOLOGY_MATRIX.md | Integration suite or structured skip; live URI/topology required. |
| 110 | Failure injection covers ambiguous outcomes. | Topology-gated | tests/integration; docs/TOPOLOGY_MATRIX.md | Integration suite or structured skip; live URI/topology required. |
| 111 | Graceful shutdown is demonstrated. | Met (offline/source-verified) | tests/offline; tests/integration; docs/FAILURE_INJECTION.md | Implemented or documented with the stated evidence. |
| 112 | Shutdown is idempotent. | Met (offline/source-verified) | tests/offline; tests/integration; docs/FAILURE_INJECTION.md | Implemented or documented with the stated evidence. |
| 113 | Cursors do not leak. | Met (offline/source-verified) | tests/offline; tests/integration; docs/FAILURE_INJECTION.md | Implemented or documented with the stated evidence. |
| 114 | Sessions do not leak. | Met (offline/source-verified) | tests/offline; tests/integration; docs/FAILURE_INJECTION.md | Implemented or documented with the stated evidence. |
| 115 | Change streams do not leak. | Met (offline/source-verified) | tests/offline; tests/integration; docs/FAILURE_INJECTION.md | Implemented or documented with the stated evidence. |
| 116 | GridFS streams do not leak. | Met (offline/source-verified) | tests/offline; tests/integration; docs/FAILURE_INJECTION.md | Implemented or documented with the stated evidence. |
| 117 | Pool waiters do not leak. | Met (offline/source-verified) | tests/offline; tests/integration; docs/FAILURE_INJECTION.md | Implemented or documented with the stated evidence. |
| 118 | BSON workers do not leak. | Met (offline/source-verified) | tests/offline; tests/integration; docs/FAILURE_INJECTION.md | Implemented or documented with the stated evidence. |
| 119 | Data Studio does not leak a server. | Met (offline/source-verified) | tests/offline; tests/integration; docs/FAILURE_INJECTION.md | Implemented or documented with the stated evidence. |
| 120 | No `MaxListenersExceededWarning` occurs. | Met (offline/source-verified) | tests/offline; tests/integration; docs/FAILURE_INJECTION.md | Implemented or documented with the stated evidence. |
| 121 | Type declarations match runtime APIs. | Qualified | tools/check-package-surface.mjs; docs/KNOWN_SOURCE_GAPS.md | Cookbook surface checks pass; upstream package-target gaps are documented. |
| 122 | Package-consumer checks pass. | Qualified | tools/check-package-surface.mjs; docs/KNOWN_SOURCE_GAPS.md | Cookbook surface checks pass; upstream package-target gaps are documented. |
| 123 | Source checks pass. | Met (offline/source-verified) | tools/validate.mjs; VALIDATION_REPORT.json; MANIFEST.json | Implemented or documented with the stated evidence. |
| 124 | Compatibility checks pass. | Qualified | tools/check-package-surface.mjs; docs/KNOWN_SOURCE_GAPS.md | Cookbook surface checks pass; upstream package-target gaps are documented. |
| 125 | Security tests pass. | Met (offline/source-verified) | tools/validate.mjs; VALIDATION_REPORT.json; MANIFEST.json | Implemented or documented with the stated evidence. |
| 126 | Unit tests pass. | Met (offline/source-verified) | tools/validate.mjs; VALIDATION_REPORT.json; MANIFEST.json | Implemented or documented with the stated evidence. |
| 127 | Integration tests pass. | Topology-gated | tests/integration; docs/TOPOLOGY_MATRIX.md | Integration suite or structured skip; live URI/topology required. |
| 128 | Benchmarks are reproducible. | Met (local reproducible evidence only) | tools/validate.mjs; VALIDATION_REPORT.json; MANIFEST.json | Implemented or documented with the stated evidence. |
| 129 | Performance claims are evidence-based. | Met (local reproducible evidence only) | tools/validate.mjs; VALIDATION_REPORT.json; MANIFEST.json | Implemented or documented with the stated evidence. |
| 130 | No external dependency is introduced. | Met (offline/source-verified) | tools/validate.mjs; VALIDATION_REPORT.json; MANIFEST.json | Implemented or documented with the stated evidence. |
| 131 | No invented API appears. | Met for cookbook artifacts | tools/validate.mjs; VALIDATION_REPORT.json; MANIFEST.json | Implemented or documented with the stated evidence. |
| 132 | No placeholder code remains. | Met for cookbook artifacts | tools/validate.mjs; VALIDATION_REPORT.json; MANIFEST.json | Implemented or documented with the stated evidence. |
| 133 | Existing RawMongo behavior is not silently broken. | Met offline; live behavior still requires integration gates | tools/validate.mjs; VALIDATION_REPORT.json; MANIFEST.json | Implemented or documented with the stated evidence. |