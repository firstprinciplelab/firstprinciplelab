# Upgrading to RawNode Axios 2

RawNode Axios 2 does not require a flag-day migration. Existing code can continue to use the V1 constructor while new code adopts the enterprise client.

## Existing CommonJS code

No import change is required:

```js
const Axios = require('@rawnodejs/axios');
const axios = new Axios();

const data = await axios.GET('https://example.com/data');
```

Legacy methods return parsed data rather than `HttpResponse`.

## Adopt the modern ESM client

```js
import { createHttpClient } from '@rawnodejs/axios';

const client = createHttpClient({ profile: 'enterprise' });
const response = await client.get('https://example.com/data');
console.log(response.status, response.data);
await client.close();
```

## Incremental migration pattern

1. Keep current V1 call sites unchanged.
2. Register `AxiosServiceProvider` in the RawNode application.
3. Define named outbound clients in `config/axios.js`.
4. Migrate high-value integrations to `app.axios('name')` or `Http`.
5. Enable `enterprise`, then `production`, after validating network allowlists and body limits.
6. Enable cache, JSON workers, HTTP/2, or circuit breakers only where the upstream benefits from them.

## Important response difference

Legacy:

```js
const data = await axios.get(url);
```

Modern:

```js
const response = await client.get(url);
const data = response.data;
```

## Error difference

Legacy callbacks retain historical string/error behavior where required. Modern calls throw typed errors with stable codes, phase, delivery state, request ID, response, and redacted diagnostics.

```js
try {
  await client.get(url, { throwHttpErrors: true });
} catch (error) {
  console.log(error.code, error.phase, error.delivery);
}
```

## Production network policy

`production` and `strict` profiles block unsafe network targets by default. Internal services must be allowlisted or explicitly enabled:

```js
security: {
  allowedHosts: ['service.internal'],
  allowPrivateNetworks: true,
}
```

Redirect targets are independently revalidated.

## Lifecycle

Modern clients own connection agents, timers, workers, queues, caches, and circuit state. Close them during application teardown:

```js
await client.close();
```

`AxiosServiceProvider` performs this automatically for framework-managed clients.
