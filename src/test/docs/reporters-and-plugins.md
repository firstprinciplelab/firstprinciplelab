# Reporters and plugins

## Built-in reporters

- `spec`: human-readable hierarchy and failures
- `pretty` / `default`: aliases for `spec`
- `dot`: compact progress
- `tap`: TAP-compatible stream
- `json`: summary and bounded event history artifact
- `ndjson`: one structured event per line
- `junit`: XML artifact
- `html`: escaped standalone report
- `summary`: one JSON summary on stdout
- `silent`: no output

All reporters consume Result Protocol v1 events.

## Reporter descriptors

```js
reporters: [
  'spec',
  { name: 'json', options: { file: 'results.json', maxEvents: 50_000 } },
  { name: './tests/reporters/audit.mjs', options: { file: 'audit.log' } },
]
```

```js
export default class AuditReporter {
  constructor(options) {
    this.options = options;
  }

  async handle(event) {
    // consume event
  }

  async dispose() {
    // flush resources
  }
}
```

Reporter failures are isolated. They are appended to the terminal summary as `RNT_REPORTER_FAILURE` and fail the run without discarding test results.

## Redaction

Machine and terminal reporters redact configured sensitive property names, assignment-like strings, query parameters, bearer tokens, and private-key blocks. HTML and XML output is escaped.

## Plugins

```js
export default {
  name: 'build-metadata',
  apiVersion: 1,

  install(context, options) {
    const off = context.on('run:start', async (event) => {
      // observe the run
    });
    context.onDispose(off);
  },

  async boot(context) {
    // parent control plane is ready
  },

  async dispose() {
    // final cleanup
  },
};
```

Accepted installer names are `install`, `setup`, and `register`. Installers may return a cleanup function or object with `dispose()`/`close()`.

Plugins run in the parent control plane and are stripped from worker configuration. This lets them coordinate events and artifacts without causing structured-clone failures.

## Plugin context

The frozen context includes:

- `apiVersion`, `name`, and plugin options
- `app` / `application`
- immutable configuration
- event bus
- `on`, `once`, and `emit`
- `addCleanup` / `onDispose`

Duplicate names and unsupported API versions fail transactionally. Already-installed plugins are rolled back when a later installation fails.
