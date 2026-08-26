# Roadmap

Version 1 prioritizes a truthful, production-supported core. Future features are staged behind explicit contracts.

## Near term

- first-party ESM loader interception with per-test module graphs
- named attachments and streamed artifact storage
- changed-line coverage from Git diff maps
- interactive watch selection and failure history
- duration-aware shard balancing across prior runs
- quarantine records with owners and expiry dates
- richer RawNode database/Redis transaction fixtures

## Deterministic systems testing

- seeded random provider
- protocol packet schedule replay
- event/Redis/Mongo record and replay
- controlled latency, disconnect, packet loss, duplication, and partial writes
- deterministic interleaving experiments

## Property and fuzz testing

- composable generators
- shrinking
- reproducible seeds and corpus persistence
- state-machine model tests
- parser/protocol/snapshot fuzz suites

## Mutation testing

- temporary-workspace mutation plans
- coverage-directed impacted tests
- survived-mutation reports
- bounded CPU and worker budgets

## Additional execution backends

- reusable batch workers with audited reset contracts
- child-process isolation for native crashes
- multi-project orchestration
- distributed work leasing and artifact merge
- browser execution through a user-provided CDP endpoint
- serverless/edge-compatible collection adapters

These features will not be exposed as stable configuration until their lifecycle, cancellation, security, and result-protocol behavior is tested end to end.
