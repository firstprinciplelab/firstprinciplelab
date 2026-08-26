# Complete Article Platform

A zero-dependency RawMongo reference application covering users, articles, tags, comments, soft deletion, scopes, repositories, factories, desired-state schema, migrations, controllers, and tests.

## Topology requirements

The default `createArticlePlatform()` path uses `MemoryMongoClient` and runs offline. Pass `{ uri }` to use a live standalone-or-better MongoDB deployment. Transactions are not required by this application.

## Run

```bash
node applications/article-platform/src/index.js
node --test applications/article-platform/tests/*.test.mjs
```

## Cleanup

`close()` closes the owned client. Live collections are application-namespaced; cleanup is explicit in deployment scripts rather than hidden in request handlers.
