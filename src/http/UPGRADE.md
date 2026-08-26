# Upgrade Guide

## Drop-in compatibility

Existing applications can replace the source with the upgraded module and continue using the default compatibility profile:

```js
const app = rawnodeHttp();
```

Run the contract suite before selecting stricter profiles.

## Adopt safe defaults

```js
const app = rawnodeHttp({ profile: 'safe' });
```

Review automatic OPTIONS/405 behavior, secure headers, request IDs, metrics, and problem responses.

## Adopt enterprise lifecycle

Move startup to `await app.start(...)`, add health/readiness endpoints, use `req.signal` in downstream operations, and call `app.close()` during deployment shutdown. Signal installation remains optional.

## Freeze and inspect routes

Resolve middleware/controller aliases before readiness, give operationally important routes names, address duplicate diagnostics, inspect `app.manifest()`, and enable strict route freezing.

## Harden input

Set explicit body, compressed-body, form, multipart, header, URL, connection, concurrency, and timeout limits. Migrate static and download paths to the shared `FileResponder` options.

## Enable context and observability

Use normalized route labels rather than raw URLs. Redact logger fields. Forward a trusted request ID and valid trace parent only from controlled infrastructure.

## Fetch/serverless adapter

The fetch bridge buffers request bodies up to a configured hard limit and converts the native response. Use it for bounded serverless invocations, not indefinite SSE or upgraded connections.
