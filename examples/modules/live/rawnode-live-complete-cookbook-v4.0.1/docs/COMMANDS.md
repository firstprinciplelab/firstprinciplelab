# RawNode Live Console Commands

## Lifecycle contract

Every command below has a finite Console boot profile. It may resolve services required to inspect or mutate Live state, but it must not start HTTP, WebSocket, TCP, UDP, Unified listeners, Live cluster loops, watchers, or heartbeat timers. Only the canonical server command owns transport startup:

```bash
node raw serve
```

Options are extracted from the latest command source. `--force` or other destructive switches retain the Console environment/confirmation policy; no option bypasses framework lifecycle safety.

## Source-derived inventory

| Signature | Purpose | Arguments | Options | JSON | Services referenced |
|---|---|---|---|---:|---|
| `live:action {component} {action}` | Run one Live action through the real runtime loop for diagnostics. | `component`, `action` | `--action-id`, `--cid`, `--json`, `--params`, `--props`, `--render-id`, `--room` | yes | `live` |
| `live:bench {component} {action}` | Benchmark the Live render/action loop without external dependencies. | `component`, `action` | `--c`, `--concurrency`, `--iterations`, `--json`, `--n`, `--params`, `--props` | yes | `live` |
| `live:doctor` | Enterprise diagnostics for RawNode Live runtime, transports, assets, rooms, state, and security. | — | `--json` | yes | `live`, `live.assetManifest`, `live.cluster`, `live.config`, `live.metrics`, `live.registry`, `live.state`, `tcp`, `ws` |
| `live:flush {key}` | Destroy one Live persistent state key, or all in-memory Live state with --all. | `key` | `--all`, `--json` | yes | `live`, `live.state` |
| `live:health` | Print RawNode Live health state. | — | `--json` | yes | `live` |
| `live:inspect {component}` | Inspect a Live component registration, static metadata, and optional rendered output. | `component` | `--cid`, `--json`, `--props`, `--render` | yes | `live`, `live.registry` |
| `live:install` | Install RawNode Live config, folders, assets, and safe defaults. | — | `--dry-run`, `--force`, `--json` | yes | command-local/application |
| `live:list {filter} {format}` | List registered Live component keys (live.registry) | `filter`, `format` | — | not exposed by source | `live.registry` |
| `live:manifest` | Print RawNode Live protocol/runtime manifest. | — | `--json` | yes | `live` |
| `live:metrics` | Print RawNode Live metrics in JSON or Prometheus text format. | — | `--json`, `--prometheus` | yes | `live`, `live.metrics` |
| `live:pages:doctor` | Diagnose RawNode Live full-page and Live SDSPA layouts, assets, and route renderer. | — | — | not exposed by source | `config`, `live`, `live.pages`, `view` |
| `live:pages:install` | Install RawNode Live full-page and Live SDSPA layouts/assets. | — | `--no-` | not exposed by source | command-local/application |
| `live:publish-assets` | Publish RawNode Live browser assets and asset manifest. | — | `--clean`, `--dest`, `--json`, `--no-devtools`, `--source` | yes | `live` |
| `live:rooms` | Inspect configured RawNode Live room policies. | — | `--json` | yes | `live`, `live.roomPolicy`, `live.rooms` |
| `live:state {key}` | Inspect a Live persistent state record by key. | `key` | `--history`, `--json` | yes | `live`, `live.state` |
| `live:test {component} {action}` | Smoke-test a Live component render and optional action through the real runtime. | `component`, `action` | `--contains`, `--json`, `--params`, `--props` | yes | `live` |
| `make:live {name}` | Create a new LiveComponent (class + .rnv view), patch routes, or patch existing components. | `name` | `--add`, `--broadcast`, `--broadcast-fields`, `--broadcast-room`, `--columns`, `--dir`, `--dry-run`, `--file`, `--force`, `--glob`, `--help`, `--import`, `--key`, `--list-templates`, `--make-model`, `--make-repo`, `--make-service`, `--model`, `--model-dir`, `--path`, `--path-template`, `--persist`, `--persist-fields`, `--persist-key`, `--persist-lock`, `--prompt`, `--props`, `--repo-dir`, `--room`, `--route`, `--route-only`, `--scope`, `--service-dir`, `--template`, `--view`, `--views` | not exposed by source | command-local/application |

## `live:action {component} {action}`

**Purpose:** Run one Live action through the real runtime loop for diagnostics.

**Arguments:** `component`, `action`

**Options:** `--action-id`, `--cid`, `--json`, `--params`, `--props`, `--render-id`, `--room`

**Machine output:** Use `--json`; the command returns structured data.

**Boot profile and cleanup:** finite. No transport or background-loop ownership. Services are resolved through the application and released by the owning provider/application lifecycle.

**Source:** `reference/console/commands/LiveActionCommand.js`.

## `live:bench {component} {action}`

**Purpose:** Benchmark the Live render/action loop without external dependencies.

**Arguments:** `component`, `action`

**Options:** `--c`, `--concurrency`, `--iterations`, `--json`, `--n`, `--params`, `--props`

**Machine output:** Use `--json`; the command returns structured data.

**Boot profile and cleanup:** finite. No transport or background-loop ownership. Services are resolved through the application and released by the owning provider/application lifecycle.

**Source:** `reference/console/commands/LiveBenchCommand.js`.

## `live:doctor`

**Purpose:** Enterprise diagnostics for RawNode Live runtime, transports, assets, rooms, state, and security.

**Arguments:** None.

**Options:** `--json`

**Machine output:** Use `--json`; the command returns structured data.

**Boot profile and cleanup:** finite. No transport or background-loop ownership. Services are resolved through the application and released by the owning provider/application lifecycle.

**Source:** `reference/console/commands/LiveDoctorCommand.js`, `vendor/rawnode-live/server/src/console/LiveDoctorCommand.js`.

## `live:flush {key}`

**Purpose:** Destroy one Live persistent state key, or all in-memory Live state with --all.

**Arguments:** `key`

**Options:** `--all`, `--json`

**Machine output:** Use `--json`; the command returns structured data.

**Boot profile and cleanup:** finite. No transport or background-loop ownership. Services are resolved through the application and released by the owning provider/application lifecycle.

**Source:** `reference/console/commands/LiveFlushCommand.js`.

## `live:health`

**Purpose:** Print RawNode Live health state.

**Arguments:** None.

**Options:** `--json`

**Machine output:** Use `--json`; the command returns structured data.

**Boot profile and cleanup:** finite. No transport or background-loop ownership. Services are resolved through the application and released by the owning provider/application lifecycle.

**Source:** `reference/console/commands/LiveHealthCommand.js`.

## `live:inspect {component}`

**Purpose:** Inspect a Live component registration, static metadata, and optional rendered output.

**Arguments:** `component`

**Options:** `--cid`, `--json`, `--props`, `--render`

**Machine output:** Use `--json`; the command returns structured data.

**Boot profile and cleanup:** finite. No transport or background-loop ownership. Services are resolved through the application and released by the owning provider/application lifecycle.

**Source:** `reference/console/commands/LiveInspectCommand.js`.

## `live:install`

**Purpose:** Install RawNode Live config, folders, assets, and safe defaults.

**Arguments:** None.

**Options:** `--dry-run`, `--force`, `--json`

**Machine output:** Use `--json`; the command returns structured data.

**Boot profile and cleanup:** finite. No transport or background-loop ownership. Services are resolved through the application and released by the owning provider/application lifecycle.

**Source:** `reference/console/commands/LiveInstallCommand.js`.

## `live:list {filter} {format}`

**Purpose:** List registered Live component keys (live.registry)

**Arguments:** `filter`, `format`

**Options:** No command-local options were found in the latest source.

**Machine output:** No `--json` branch was found in this command source. Use the documented human/return contract.

**Boot profile and cleanup:** finite. No transport or background-loop ownership. Services are resolved through the application and released by the owning provider/application lifecycle.

**Source:** `reference/console/commands/LiveListCommand.js`.

## `live:manifest`

**Purpose:** Print RawNode Live protocol/runtime manifest.

**Arguments:** None.

**Options:** `--json`

**Machine output:** Use `--json`; the command returns structured data.

**Boot profile and cleanup:** finite. No transport or background-loop ownership. Services are resolved through the application and released by the owning provider/application lifecycle.

**Source:** `reference/console/commands/LiveManifestCommand.js`.

## `live:metrics`

**Purpose:** Print RawNode Live metrics in JSON or Prometheus text format.

**Arguments:** None.

**Options:** `--json`, `--prometheus`

**Machine output:** Use `--json`; the command returns structured data.

**Boot profile and cleanup:** finite. No transport or background-loop ownership. Services are resolved through the application and released by the owning provider/application lifecycle.

**Source:** `reference/console/commands/LiveMetricsCommand.js`.

## `live:pages:doctor`

**Purpose:** Diagnose RawNode Live full-page and Live SDSPA layouts, assets, and route renderer.

**Arguments:** None.

**Options:** No command-local options were found in the latest source.

**Machine output:** No `--json` branch was found in this command source. Use the documented human/return contract.

**Boot profile and cleanup:** finite. No transport or background-loop ownership. Services are resolved through the application and released by the owning provider/application lifecycle.

**Source:** `vendor/rawnode-live/server/src/console/LivePageDoctorCommand.js`.

## `live:pages:install`

**Purpose:** Install RawNode Live full-page and Live SDSPA layouts/assets.

**Arguments:** None.

**Options:** `--no-`

**Machine output:** No `--json` branch was found in this command source. Use the documented human/return contract.

**Boot profile and cleanup:** finite. No transport or background-loop ownership. Services are resolved through the application and released by the owning provider/application lifecycle.

**Source:** `vendor/rawnode-live/server/src/console/LivePageInstallCommand.js`.

## `live:publish-assets`

**Purpose:** Publish RawNode Live browser assets and asset manifest.

**Arguments:** None.

**Options:** `--clean`, `--dest`, `--json`, `--no-devtools`, `--source`

**Machine output:** Use `--json`; the command returns structured data.

**Boot profile and cleanup:** finite. No transport or background-loop ownership. Services are resolved through the application and released by the owning provider/application lifecycle.

**Source:** `reference/console/commands/LivePublishAssetsCommand.js`.

## `live:rooms`

**Purpose:** Inspect configured RawNode Live room policies.

**Arguments:** None.

**Options:** `--json`

**Machine output:** Use `--json`; the command returns structured data.

**Boot profile and cleanup:** finite. No transport or background-loop ownership. Services are resolved through the application and released by the owning provider/application lifecycle.

**Source:** `reference/console/commands/LiveRoomsCommand.js`.

## `live:state {key}`

**Purpose:** Inspect a Live persistent state record by key.

**Arguments:** `key`

**Options:** `--history`, `--json`

**Machine output:** Use `--json`; the command returns structured data.

**Boot profile and cleanup:** finite. No transport or background-loop ownership. Services are resolved through the application and released by the owning provider/application lifecycle.

**Source:** `reference/console/commands/LiveStateCommand.js`.

## `live:test {component} {action}`

**Purpose:** Smoke-test a Live component render and optional action through the real runtime.

**Arguments:** `component`, `action`

**Options:** `--contains`, `--json`, `--params`, `--props`

**Machine output:** Use `--json`; the command returns structured data.

**Boot profile and cleanup:** finite. No transport or background-loop ownership. Services are resolved through the application and released by the owning provider/application lifecycle.

**Source:** `reference/console/commands/LiveTestCommand.js`.

## `make:live {name}`

**Purpose:** Create a new LiveComponent (class + .rnv view), patch routes, or patch existing components.

**Arguments:** `name`

**Options:** `--add`, `--broadcast`, `--broadcast-fields`, `--broadcast-room`, `--columns`, `--dir`, `--dry-run`, `--file`, `--force`, `--glob`, `--help`, `--import`, `--key`, `--list-templates`, `--make-model`, `--make-repo`, `--make-service`, `--model`, `--model-dir`, `--path`, `--path-template`, `--persist`, `--persist-fields`, `--persist-key`, `--persist-lock`, `--prompt`, `--props`, `--repo-dir`, `--room`, `--route`, `--route-only`, `--scope`, `--service-dir`, `--template`, `--view`, `--views`

**Machine output:** No `--json` branch was found in this command source. Use the documented human/return contract.

**Boot profile and cleanup:** finite. No transport or background-loop ownership. Services are resolved through the application and released by the owning provider/application lifecycle.

**Source:** `reference/console/commands/MakeLiveCommand.js`.

## Machine-readable inventory

Run:

```bash
node tools/build-command-inventory.mjs
cat validation/command-inventory.json
```

The `examples/live/30-console` test verifies the current signatures. Production Console profiles should preserve strict machine output, environment policy, destructive confirmation, service requirements, and the runtime-start guard.
