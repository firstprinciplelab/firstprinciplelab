# CLI

Both executables are aliases:

```bash
rnt <command>
rawnode-test <command>
```

## Commands

| Command | Purpose |
|---|---|
| `run` | discover and execute tests |
| `watch` | re-run impacted tests after changes |
| `list` | collect and print test manifests |
| `related` | show tests related to source files |
| `changed` | use Git changes as related inputs |
| `failed` | re-run cached failed files |
| `coverage` | enable V8 precise coverage |
| `snapshots` | update snapshots; add `--prune` to remove stale records |
| `doctor` | inspect workers, inspector, filesystem, and runtime support |
| `inspect` | print normalized config, discovery, and dependency graph |
| `init` | create `rawnode.test.mjs` |
| `bench` | benchmark core hot paths |
| `load` | run the built-in HTTP load generator |

## Selection examples

```bash
rnt run --grep "billing > refunds"
rnt run --tag integration --exclude-tag slow
rnt related src/billing/refund.js
rnt changed --base origin/main
rnt failed
```

## Reproducibility and CI

```bash
rnt run --seed release-2026-07-11
rnt run --shard 2/5 --seed release-2026-07-11
rnt run --concurrency 8 --fail-on-flaky
```

All shards must use the same seed and configuration.

## Machine output

```bash
rnt doctor --json
rnt inspect --compact
rnt run --reporter summary
```

The `summary` reporter writes one JSON object. `json` stores the terminal summary and bounded event history. `ndjson` emits one event per line.

## Exit codes

| Code | Meaning |
|---:|---|
| 0 | success |
| 1 | execution or reporting failure |
| 2 | flaky recovery under `--fail-on-flaky` |
| 3 | configuration/doctor failure |
| 130 | interrupted |
