# Enterprise Operations

## Promotion model

Promote one stable, redacted snapshot artifact between environments. Environment-specific secret providers and signed runtime overlays remain outside the artifact.

## Rollout sequence

1. Build and validate a candidate.
2. Run production policy and schema migrations.
3. Sign the envelope.
4. Ask every node to verify and dry-run.
5. Commit by all-node, quorum, canary-first, or best-effort policy.
6. Compare final version and hash across nodes.
7. Record audit and deployment identifiers.
8. Roll back through the same verified path if required.

## Readiness

Readiness should include current profile, snapshot version/hash, source freshness, policy status, plugin health, worker pressure, secret-provider status, and last-known-good age.

## Capacity

Bound by bytes as well as counts. A small number of huge snapshots, audit records, worker jobs, or remote payloads can otherwise exhaust memory despite item limits.

## Incident response

- Stop remote mutation while preserving reads.
- Keep serving the current immutable snapshot.
- Verify audit-chain continuity.
- Compare node hashes.
- Recover a signed last-known-good artifact or perform a validated rollback.
- Rotate any potentially exposed signing or application keys.
