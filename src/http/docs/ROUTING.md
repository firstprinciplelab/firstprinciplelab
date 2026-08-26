# Routing

## Registration

```js
app.get('/users/:id', showUser);
app.post('/users', createUser);
app.all('/health/*', healthFallback);
app.use('/api', apiRouter);
```

Arrays, nested arrays, functions, handler objects, middleware aliases, controller descriptors such as `[Controller, 'show']`, and container-resolved strings are supported.

## Groups

```js
app.group({
  prefix: '/api',
  name: 'api.',
  middleware: ['auth'],
  where: { id: '\\d+' },
  domain: '{tenant}.example.com',
  version: 'v1',
  timeout: 2_000,
  meta: { surface: 'public' },
  tags: ['api'],
}, () => {
  app.get('/users/:id', handler).name('users.show');
});
```

Groups nest and compose prefixes, names, middleware, constraints, domains, versions, deadlines, metadata, and tags.

## Constraints

`where()` accepts a string pattern, `RegExp`, or synchronous predicate. Convenience methods include `whereNumber()`, `whereUuid()`, and `whereAlphaNumeric()`.

Domain placeholders are exposed through `req.domainParams`. Strict profile versioned routes require an exact `Accept-Version` header or `?version=` value.

## Named routes

```js
app.get('/reports/:year', handler).name('reports.year').whereNumber('year');
app.url('reports.year', { year: 2026, format: 'csv' });
```

## Resource routes

`resource()` creates index, create, store, show, edit, update via PUT and PATCH, and destroy routes. `apiResource()` omits create/edit. `only`, `except`, `name`, and parameter options are supported.

## Introspection and compilation

```js
app.printRoutes();
app.explain('GET', '/users/42');
app.routes();
app.manifest();
app.freezeRoutes();
```

The manifest is deeply frozen and contains schema version, counts, method distribution, names, middleware labels, constraints, domain, version, timeout, metadata, and tags. Duplicate paths and names are diagnosed during registration.

## Method behavior

Safe, strict, and enterprise profiles synthesize OPTIONS and standards-compliant 405 responses with `Allow`. Explicit OPTIONS routes retain registration semantics. Compatibility mode preserves the former 404 method-mismatch behavior.
