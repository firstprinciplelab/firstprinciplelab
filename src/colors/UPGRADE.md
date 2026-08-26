# Upgrading to RawNode Colors 1.1

The package root remains backward-compatible. Existing imports and chained styles require no migration.

## Recommended production migration

1. Keep existing formatting calls unchanged.
2. Replace long-running legacy progress, spinner, chart, wave, and dashboard calls with `Colors.terminal()` components when touching that code.
3. Use `Colors.create({ profile: 'safe' })` at trust boundaries.
4. Use semantic roles instead of hard-coded colors in application logs.
5. Dispose runtimes and terminal sessions during the RawNode application teardown hook.
6. Run `rawnode-colors doctor --imports --json` in deployment diagnostics.
7. Run `npm test` and compare the compatibility manifest before publishing extensions.

## Why legacy effects remain

Some historical helpers still write directly to the terminal or own timers. Removing or silently changing those output semantics would violate the compatibility guarantee. Forced process exits and per-component signal listeners have been removed; legacy controllers now share the central signal coordinator. The historical rendering paths remain available under the compatibility surface, while the new terminal runtime provides bounded, backpressure-aware, host-controlled replacements. The doctor reports the remaining direct-write and timer locations explicitly.
