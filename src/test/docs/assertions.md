# Assertions

## Core matchers

RawNode Test includes identity, structural, type, numeric, string, collection, property, exception, mock, promise, and snapshot matchers.

```js
expect(value).toBe(reference);
expect(value).toEqual({ id: expect.any(Number) });
expect(value).toStrictEqual(expected);
expect(value).toMatchObject({ status: 'active' });
expect(value).toHaveProperty('profile.name', 'Ada');
expect(value).toContainEqual({ id: 7 });
expect(fn).toThrow(/invalid/i);
await expect(promise).resolves.toMatchObject({ ok: true });
await expect(promise).rejects.toThrow('denied');
```

Structural comparison handles cycles, Maps, Sets, typed arrays, sparse arrays, symbols, and nested asymmetric matchers.

## Asymmetric matchers

```js
expect(payload).toEqual({
  id: expect.any(String),
  meta: expect.objectContaining({ source: 'api' }),
  roles: expect.arrayContaining(['member']),
  email: expect.stringMatching(/@example\.com$/),
});
```

Negated asymmetric matchers are exposed through `expect.not`.

## Assertion counts

```js
expect.assertions(2);
expect.hasAssertions();
```

The executor verifies these contracts after the test body and hooks complete.

## Soft assertions

```js
expect.soft(user.name).toBe('Ada');
expect.soft(user.active).toBe(true);
```

Soft failures are aggregated so all checks run while the test still fails once.

## Custom matchers

```js
expect.extend({
  async toBeEventuallyReady(actual) {
    const pass = await actual.ready();
    return {
      pass,
      message: () => 'expected resource to become ready',
    };
  },
});
```

Matchers return a boolean or `{ pass, message }`, synchronously or asynchronously.

## Diffs

Matcher logic returns structured evidence. Terminal and machine reporters format it independently, preserving useful actual/expected fields without coupling assertions to ANSI output.
