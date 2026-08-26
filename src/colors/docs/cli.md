# CLI reference

The executable is `rawnode-colors`.

## `doctor`

```bash
rawnode-colors doctor --imports --syntax --json
```

Reports runtime health, capabilities, the public compatibility count, source
syntax, unresolved relative imports, public entry-point imports, and lifecycle
risk locations. Historical compatibility paths are reported separately from
the managed enterprise layer.

## `capabilities`

Displays TTY status, dimensions, detected color level, hyperlink support, and
Unicode profile.

## `inspect`

Explains terminal sequences, stripped text, visible width, and security-policy
decisions for a value. Use `--hex` when passing encoded bytes.

## `theme:validate`

Validates one theme or all registered themes without mutating the active theme.

## `demo`

Renders a deterministic feature overview for a selected color level and width.

## `benchmark`

Runs the first-party styling and Unicode microbenchmark. Results describe the
current machine and Node version; they are not universal performance claims.
