# Configuration

RawNode Colors can be configured directly, through the RawNode service provider,
or through the exported `rawnode-colors/config` object. Configuration is copied,
prototype-safe, and scoped to one runtime.

```js
import { createColors } from 'rawnode-colors';

const colors = createColors({
  profile: 'safe',
  forcedLevel: 3,
  legacy: true,
  optimizePipelines: true,
  cache: {
    dynamicStyles: 256,
    parsedColors: 1024,
    compiledStyles: 2048,
  },
  terminal: {
    highWaterMarkBytes: 4 * 1024 * 1024,
    maxPendingItems: 10_000,
    overflow: 'coalesce',
    manageSignals: false,
  },
});
```

## Profiles

- `compat` preserves historical output behavior and attaches the legacy surface.
- `safe` sanitizes untrusted terminal text and validates hyperlinks.
- `strict` enforces the tightest limits and raises typed errors for rejected input.

The `profile` controls overall runtime behavior. `security.mode` may be supplied
separately when a migration requires compatibility styling with a stricter text
boundary.

## Environment variables

The built-in configuration recognizes:

| Variable | Purpose |
|---|---|
| `COLORS_PROFILE` | `compat`, `safe`, or `strict` |
| `COLORS_FORCE_LEVEL` | Color level `0`–`3` |
| `COLORS_LEGACY` | Attach the v1 compatibility surface |
| `COLORS_OPTIMIZE_PIPELINES` | Normalize and compile style pipelines |
| `COLORS_SECURITY_MODE` | Security policy override |
| `COLORS_LINK_PROTOCOLS` | Comma-separated hyperlink scheme allowlist |
| `COLORS_MAX_TEXT_BYTES` | Maximum accepted text size |
| `COLORS_METRICS` | Enable or disable metrics |
| `COLORS_THEME` | Initial semantic theme |
| `COLORS_TERMINAL_MAX_ITEMS` | Pending writer item cap |
| `COLORS_TERMINAL_OVERFLOW` | `coalesce`, `drop-oldest`, `drop-new`, or `error` |
| `COLORS_MANAGE_SIGNALS` | Let terminal sessions observe process signals |

The exported config object reads environment values at module evaluation time:

```js
import colorsConfig from 'rawnode-colors/config';
```

For tests and multi-tenant processes, prefer explicit options so each runtime is
deterministic and isolated.
