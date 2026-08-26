# Fixtures

Fixtures model resources and their cleanup. They are dependency-aware, timeout-aware, cached by scope, and disposed in reverse creation order.

## Inline fixture

```js
fixture('database', async ({ signal }) => {
  const db = await connect({ signal });
  return {
    value: db,
    dispose: () => db.close(),
  };
}, { scope: 'file', timeout: '10s' });
```

## Dependencies

```js
fixture('repository', ({ fixtures }) => {
  return new UserRepository(fixtures.database);
}, { dependencies: ['database'] });
```

Dependency cycles fail before the test body begins.

## Scopes

| Scope | Lifetime in v1 |
|---|---|
| `test` | one test attempt |
| `suite` | one selected suite in the file |
| `file` | one file worker |
| `run` | equivalent to file scope under fresh-file isolation |

A retry gets a fresh test-scoped fixture cache.

## Automatic fixtures

```js
fixture('trace', createTrace, { automatic: true });
```

Automatic fixtures resolve for every selected test without appearing in `fixtures` options.

## Module-backed configuration

```js
export default defineConfig({
  fixtures: {
    redis: {
      module: './tests/fixtures/redis.mjs',
      export: 'redisFixture',
      options: { database: 15 },
      scope: 'file',
      timeout: '5s',
    },
  },
});
```

```js
export async function redisFixture(context, options) {
  const client = await createClient(options);
  return { value: client, dispose: () => client.close() };
}
```

In-memory fixture functions are intentionally not accepted in configuration because configuration crosses the worker boundary. Register functions in setup files or use module descriptors.

## Built-ins

- `tmp`: a test-scoped temporary directory with recursive cleanup
- `logger`: routes structured levels to the test log

RawNode mode adds application and protocol fixtures documented in [RawNode testing](rawnode-testing.md).
