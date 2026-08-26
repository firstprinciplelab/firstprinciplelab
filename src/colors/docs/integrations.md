# RawNode framework integrations

## Service provider

`ColorsServiceProvider` integrates without importing framework internals. It
works with either `app.singleton()` / `app.resolve()` or equivalent methods on
`app.container`.

```js
import { ColorsServiceProvider } from 'rawnode-colors/integrations';

export const providers = [ColorsServiceProvider];
```

The provider binds:

- `colors`
- `colors.runtime`
- `colors.metrics`
- `colors.security`
- `colors.themes`
- `colors.plugins`
- `colors.terminal`
- `colors.commands`
- six `command.colors.*` command bindings

It also installs non-enumerable application helpers when those names are free:

```js
app.colors();
app.color();
app.terminal();
```

During boot it can register command objects with the framework command registry
and dispatch `internal:colors:ready` and `colors:ready`. During teardown it
removes hooks and helpers and disposes the scoped runtime.

## Logger formatter

`ColorLogFormatter` emits semantic terminal output for a TTY and JSON for a
redirected stream. It recursively redacts common credential fields before
rendering.

```js
import { createColorLogFormatter } from 'rawnode-colors/integrations';

const format = createColorLogFormatter(app.colors(), {
  mode: 'auto',
  stream: process.stdout,
  levelRoles: { audit: 'accent' },
});

logger.setFormatter(format);
```

Supported modes are `auto`, `pretty`, `plain`, and `json`. The formatter never
adds ANSI to JSON output and uses semantic theme roles rather than hard-coded
application colors.

## Graceful application shutdown

The provider owns its runtime, so framework shutdown should call provider
`teardown()` or `close()`. Standalone integrations should dispose explicitly:

```js
const colors = app.resolve('colors');
try {
  // application work
} finally {
  await colors.dispose();
}
```

Neither the provider nor managed components call `process.exit()`.
