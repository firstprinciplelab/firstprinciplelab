# RawNode RawMongo Complete Cookbook

A source-audited handbook, progressive examples suite, integration guide, operational runbook and production-deployment package for the latest uploaded RawMongo and RawBSON runtime.

## Start here

- [Definitive Handbook](HANDBOOK.md)
- [100 Progressive Examples](examples/README.md)
- [Source Audit](docs/SOURCE_AUDIT.md)
- [Public API Reference](docs/PUBLIC_API_REFERENCE.md)
- [API-to-Example Index](docs/API_TO_EXAMPLE_INDEX.md)
- [Command Reference](docs/COMMAND_REFERENCE.md)
- [Environment Reference](docs/ENVIRONMENT_REFERENCE.md)
- [Topology Matrix](docs/TOPOLOGY_MATRIX.md)
- [Failure Injection](docs/FAILURE_INJECTION.md)
- [Production Deployment](docs/PRODUCTION_DEPLOYMENT.md)
- [Operational Runbook](docs/OPERATIONS_RUNBOOK.md)
- [Acceptance Matrix](docs/ACCEPTANCE_MATRIX.md)
- [Validation Status](docs/VALIDATION_STATUS.md)
- [Release Index](RELEASE_INDEX.json)
- [Known Source Gaps](docs/KNOWN_SOURCE_GAPS.md)

## Complete applications

- [Article Platform](applications/article-platform/README.md)
- [Multi-Tenant Commerce](applications/multi-tenant-commerce/README.md)
- [Enterprise Operations](applications/enterprise-operations/README.md)

## Validate

```bash
node tools/validate.mjs
node --test tests/integration/*.test.mjs
node benchmarks/run.mjs
node tools/build-manifest.mjs
```

The integration suite is environment-gated. An absent URI yields a skip, not a live certification. The benchmark is local evidence only and makes no cross-framework claim.

## Accuracy labels

- **Source-verified offline:** imported and executed without a MongoDB server.
- **Topology-gated:** API is verified, but behavior requires the stated MongoDB deployment.
- **Framework/application integration:** complete adapter/code is supplied; the actual application container/modules must be present.
- **Application extension:** fills an explicitly documented configuration/packaging gap without changing RawMongo internals.
