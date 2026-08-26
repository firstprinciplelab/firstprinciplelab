# Mocking and virtual time

Every test receives its own `MockSandbox` through `context.mock` and the imported `mock` facade.

## Mock functions

```js
const load = mock.fn()
  .mockResolvedValue({ id: 1 })
  .mockResolvedValueOnce({ id: 2 });

await load('first');
expect(load).toHaveBeenCalledWith('first');
expect(load).toHaveBeenCalledTimes(1);
```

Mocks record calls, contexts, instances, results, last call, and global invocation order.

## Spies and stubs

```js
const spy = mock.spyOn(service, 'save');
mock.stub(config, 'mode', 'test');

expect(spy).toHaveBeenCalled();
```

The sandbox restores properties after each attempt, including retries.

## Module mocking

```js
mock.module('./clock.cjs', () => ({ now: () => 123 }));
const clock = mock.requireActual('./clock.cjs');
```

The stable v1 bridge supports scoped CommonJS interception. ESM code should prefer dependency injection or module-backed fixtures until the first-party ESM loader contract is promoted.

## Virtual clock

```js
const clock = mock.useFakeTimers({ now: new Date('2026-01-01T00:00:00Z') });

const events = [];
setTimeout(() => events.push('later'), 100);
await clock.tickAsync(100);
expect(events).toEqual(['later']);

clock.setSystemTime(new Date('2026-01-02T00:00:00Z'));
clock.runOnlyPending();
mock.useRealTimers();
```

The virtual clock covers Date, timeouts, intervals, immediates, deterministic ordering, async callbacks, and cycle protection.

## Environment and network

```js
mock.env.set('APP_ENV', 'test');
mock.env.chdir(tempDirectory);
mock.guardNetwork({ allowLoopback: true });
```

Environment, working-directory, and network changes are restored after the test.

## Concurrent test restriction

Tests running concurrently in the same file may not mutate worker-global facilities such as timers, module loading, environment variables, process working directory, or network guards. Attempting this fails with an explicit concurrency-safety error. Use sequential tests or dependency injection.
