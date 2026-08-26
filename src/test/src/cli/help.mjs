'use strict';

export const HELP = `RawNode Test — zero-dependency, worker-isolated test platform

Usage:
  rnt [command] [options]

Commands:
  run                 Discover and run tests (default)
  watch               Run impacted tests as files change
  list                List collected tests without executing them
  related <files...>  List tests related to source files
  changed             Run tests affected by git changes
  failed              Re-run files that failed previously
  coverage            Run tests with V8 coverage
  snapshots           Update snapshots (add --prune to remove stale entries)
  bench               Benchmark RawNode Test hot paths
  load                Run the built-in HTTP load generator
  doctor              Validate runtime, workers, inspector, and filesystem
  inspect             Print normalized configuration and discovery details
  init                Create rawnode.test.mjs

Common options:
  --config <file>              Configuration file
  --grep <pattern>             Filter full test names
  --tag <tag>                  Require a tag (repeatable)
  --exclude-tag <tag>          Exclude a tag (repeatable)
  --seed <seed>                Reproduce ordering
  --shard <index/total>        Deterministic CI shard
  --concurrency <n|auto>       File-worker concurrency
  --test-concurrency <n>       Concurrent tests per file
  --timeout <duration>         Test timeout, e.g. 500ms or 10s
  --retries <n>                Per-test retries
  --bail                       Stop queuing after first failed file
  --fail-on-flaky              Return exit code 2 when retries recover a test
  --reporter <name>            spec, dot, tap, json, ndjson, junit, html, summary
  --coverage                   Enable V8 precise coverage
  --update-snapshots           Update snapshot records
  --strict-non-blocking <mode> off, audit, warn, enforce, framework-only, all
  --colors <auto|0|1|2|3>      Terminal color policy
  --colors-module <specifier>  Optional RawNode Colors module
  --json                       Machine-readable command output
  -h, --help                   Show help
  -v, --version                Show version
`;
