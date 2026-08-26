# RawNode Colors

RawNode Colors is a zero-dependency terminal styling and rendering platform for Node.js. It preserves the complete v1 callable color API while adding isolated runtimes, semantic themes, structured styled text, ANSI/plain/HTML/token renderers, managed terminal components, lifecycle-safe plugins, security profiles, metrics, diagnostics, and an enterprise CLI.

```js
import Colors from 'rawnode-colors';

console.log(Colors.bold.red('RawNode'));
console.log(Colors.fg('#7c3aed').underline('Truecolor'));
console.log(Colors.role('success')('Application ready'));
```

## Compatibility guarantee

The package root remains a callable style builder. Existing chained styles, helpers, gradients, charts, animations, dashboards, aliases, and attached legacy properties remain present. The enterprise APIs are additive. The original v1 public descriptor manifest is exercised by contract tests on every release.

Historical terminal effects are also available explicitly through `Colors.legacy`. New application code should use the managed component APIs because they centralize cursor ownership, backpressure, timers, and disposal.

## Isolated runtimes

```js
const safe = Colors.create({
  profile: 'safe',
  forcedLevel: 3,
});

const plainLogs = Colors.for(logStream, {
  forcedLevel: 0,
  legacy: false,
});

console.log(safe.bold.fg('#22c55e')('isolated'));
await safe.dispose();
await plainLogs.dispose();
```

An instance owns its configuration, aliases, themes, hooks, plugins, metrics, data sources, capability detector, and terminal sessions. Changes do not leak to other instances.

## Structured output

`StyledText` keeps untrusted text separate from style operations until the final renderer.

```js
const message = Colors.fragment(
  Colors.text('Build '),
  Colors.text('passed').role('success'),
  Colors.text(' in '),
  Colors.text('42 ms').style('bold accent'),
);

Colors.render(message);                       // ANSI
Colors.plain(message);                        // plain text
Colors.html(message);                         // escaped HTML
Colors.tokens(message);                       // structured tokens
```

## Managed terminal components

```js
const terminal = Colors.terminal({
  overflow: 'coalesce',
  maxPendingBytes: 4 * 1024 * 1024,
});

const progress = terminal.progress({ total: 100, label: 'Compiling' });
progress.start();
progress.update(40);
await progress.finish();

const spinner = terminal.spinner({ text: 'Deploying' }).start();
await spinner.succeed('Deployed');

await terminal.dispose();
```

The terminal session owns writes, backpressure, render coalescing, cursor visibility, alternate-screen state, resize listeners, input state, components, and optional signal management. Signal interception is disabled by default so the host application retains process lifecycle control.

## Semantic themes

```js
Colors.defineTheme('brand', {
  roles: {
    success: { fg: '#22c55e', effects: ['bold'] },
    error: { fg: '#ef4444', effects: ['bold'] },
    accent: '#8b5cf6',
  },
  symbols: { success: '✓', error: '✗' },
});

Colors.useTheme('brand');
console.log(Colors.role('accent')('RawNode'));
```

Themes support inheritance, validation, dark/light metadata, semantic roles, and symbols. Meaning should not depend on color alone; symbols and labels remain available for accessible output.

## Plugins and hooks

```js
await Colors.useAsync({
  name: 'company-console',
  version: '1.0.0',
  register(ctx) {
    ctx.alias('brand', { fg: '#7c3aed', effects: ['bold'] });
    ctx.on('onError', (error) => audit(error), { priority: -100 });
  },
});

console.log(Colors.brand('Hello'));
```

Plugins are named, ordered, isolated per runtime, diagnosable, and disposable. Duplicate handling is configurable. Hooks support priority, one-shot listeners, depth protection, sync/async dispatch, and explicit error policies.

## Security profiles

- `compat` preserves historical behavior.
- `safe` removes terminal control injection and bidi controls while preserving normal text formatting.
- `strict` applies tight text and URL rules and requires explicit trusted ANSI.

```js
const secure = Colors.create({ profile: 'strict' });
const escaped = secure.sanitize(userInput);
const trusted = secure.trustedAnsi('\u001b[1moperator-approved\u001b[22m');
```

Hyperlinks are scheme-validated. CSI, OSC, DCS, APC, PM, SOS, C0/C1 controls, malformed sequences, oversized input, and dangerous URL schemes are handled by the configured policy.

## Observability

```js
Colors.stats();       // v1-compatible counters
Colors.metrics();     // counters, gauges, and timing summaries
Colors.health();
Colors.snapshot();
Colors.prometheus();  // Prometheus text exposition
```

Metrics cover style application, degradation, parsing and compilation caches, rendered bytes, links, errors, terminal pressure, dropped/coalesced frames, active resources, plugin activity, and component lifecycle.

## CLI

```text
rawnode-colors doctor --imports --json
rawnode-colors doctor --imports --syntax --json
rawnode-colors capabilities --json
rawnode-colors demo --level=3
rawnode-colors inspect "\u001b[31mhello\u001b[0m" --json
rawnode-colors theme:validate accessible --json
rawnode-colors benchmark --iterations=250000 --rounds=5 --warmup=10000 --json
```

`doctor` validates the public entry points and relative import graph, reports capabilities and health, and separates historical compatibility risks from the managed runtime. `npm run check` performs a complete syntax pass.

## Package entry points

```js
import Colors from 'rawnode-colors';
import { ColorsRuntime } from 'rawnode-colors/core';
import { TerminalSession } from 'rawnode-colors/terminal';
import { ProgressBar } from 'rawnode-colors/components';
import { ThemeRegistry } from 'rawnode-colors/themes';
import { PluginManager } from 'rawnode-colors/plugins';
import { TerminalSecurityPolicy } from 'rawnode-colors/security';
import { ColorsMetrics } from 'rawnode-colors/observability';
import { HttpJsonDataSource } from 'rawnode-colors/data-sources';
import { ColorsServiceProvider, ColorLogFormatter } from 'rawnode-colors/integrations';
import colorsConfig from 'rawnode-colors/config';
import { MemoryTTY, FakeClock } from 'rawnode-colors/testing';
```

## RawNode framework integration

```js
import { ColorsServiceProvider } from 'rawnode-colors/integrations';

export const providers = [ColorsServiceProvider];
```

The provider binds the scoped runtime, metrics, security policy, themes,
plugins, managed terminal, and six `colors:*` command objects. It also exposes
`app.colors()`, `app.color()`, and `app.terminal()` when those helper names are
available, then restores the application object during teardown.

For logger output, `ColorLogFormatter` selects semantic TTY formatting or JSON
based on the destination stream and redacts common credential fields before
rendering.

## Data sources

```js
import { HttpJsonDataSource } from 'rawnode-colors/data-sources';

Colors.dataSources.set('service-health', new HttpJsonDataSource({
  url: 'https://status.example.test/health',
  timeoutMs: 2000,
  maxBytes: 128 * 1024,
}));
```

Data sources are lazy, abort-aware, response-size bounded, independently
replaceable, and closed exactly once with their owning runtime.

## Configuration and shutdown

The `rawnode-colors/config` subpath provides environment-driven RawNode defaults.
Direct `createColors()` options remain preferable for isolated tests, workers,
and tenants. Managed runtimes never force process exit; close them from the
host application's teardown lifecycle:

```js
const colors = Colors.create({ profile: 'safe' });
try {
  // work
} finally {
  await colors.dispose();
}
```

## Requirements

- Node.js 18.18 or newer
- ESM
- Zero external runtime dependencies

See `docs/` for architecture, configuration, RawNode integrations, data sources, terminal lifecycle, security, observability, testing, CLI usage, compatibility, performance, and release validation.
