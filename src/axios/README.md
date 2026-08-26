# RawNode Axios

**RawNode Axios 2** is a zero-dependency, compatibility-preserving, enterprise outbound HTTP runtime built entirely on primitive Node.js modules.

It keeps the original RawNode Axios surface—including the `Transform`-based constructor, uppercase and lowercase verbs, callbacks, events, replay history, middleware, stream helpers, and runtime composition—while adding a new ESM-first request engine with one canonical lifecycle.

```text
Request
  → normalize and freeze
  → security and DNS policy
  → interceptors
  → semantic cache / coalescing
  → scheduler and circuit breaker
  → retry budget
  → HTTP/1.1 or HTTP/2 transport
  → bounded decode / validation
  → response interceptors
  → metrics, events, diagnostics
```

## What problem does RawNode Axios solve?

Small HTTP wrappers are pleasant until an application needs cancellation, precise timeouts, streamed uploads, response limits, safe redirects, retries that understand idempotency, circuit breakers, connection pools, SSRF controls, cache revalidation, request fakes, observability, graceful shutdown, and compatibility with existing code.

RawNode Axios provides those capabilities as one coherent runtime without adding an npm dependency or replacing the Node.js transport stack.

## Requirements

- Node.js 20.19 or newer
- No runtime, optional, or peer dependencies
- ESM is canonical; CommonJS remains supported at the package root

## Modern usage

```js
import { createHttpClient } from '@rawnodejs/axios';

const client = createHttpClient({
  profile: 'production',
  baseURL: 'https://api.example.com',
  timeout: {
    connectMs: 3_000,
    headersMs: 10_000,
    bodyIdleMs: 15_000,
    totalMs: 20_000,
  },
});

try {
  const response = await client
    .acceptJson()
    .withToken(process.env.API_TOKEN)
    .retry(3, 100)
    .get('/users', { page: 1 });

  if (response.successful()) {
    console.log(response.data);
  }
} finally {
  await client.close();
}
```

## Laravel-style `Http` facade

```js
import { Http } from '@rawnodejs/axios';

const response = await Http
  .baseUrl('https://api.example.com')
  .acceptJson()
  .withHeaders({ 'X-Application': 'rawnode' })
  .timeout(10_000)
  .retry(3, 150)
  .get('/health');

console.log(response.status, response.data);
```

## JSON, forms, and multipart uploads

```js
const created = await client
  .asJson()
  .post('https://api.example.com/orders', {
    sku: 'RN-1000',
    quantity: 2,
  });

const token = await client
  .asForm()
  .post('https://identity.example.com/token', {
    grant_type: 'client_credentials',
  });

const upload = await client
  .pending()
  .field('title', 'RawNode')
  .attach('asset', readableStream, 'asset.bin', {
    'Content-Type': 'application/octet-stream',
  })
  .post('https://uploads.example.com/assets');
```

Multipart bodies stream with backpressure. A known content length is used when all parts have known sizes; otherwise Node.js chunked transfer is used.

## Streaming and downloads

```js
const response = await client.get('https://example.com/archive.tar', {
  responseType: 'stream',
});

for await (const chunk of response.stream()) {
  // Consume at the downstream pace.
}

await client.get('https://example.com/manual.pdf', {
  responseType: 'buffer',
  sink: './storage/manual.pdf',
});
```

Buffered responses are guarded by raw-byte, decoded-byte, and decompression-ratio limits. Stream responses are returned without buffering.

## Named clients

```js
import { AxiosManager, HttpFacade } from '@rawnodejs/axios';

const manager = new AxiosManager({
  profile: 'production',
  default: 'internal',
  clients: {
    internal: {
      baseURL: 'https://internal.example.com',
      timeout: { totalMs: 5_000 },
    },
    payments: {
      baseURL: 'https://payments.example.com',
      headers: { Authorization: `Bearer ${process.env.PAYMENTS_TOKEN}` },
      retry: { maxAttempts: 2 },
      circuitBreaker: { enabled: true },
    },
  },
});

const Http = new HttpFacade(manager);
const payment = await Http.post('/charges', { amount: 5000 }, {}, 'payments');

await manager.close();
```

Each named client owns independent policies, agents, scheduler pressure, retry budget, circuit state, cache partition, metrics, and diagnostics.

## Interceptors

```js
const requestInterceptor = client.interceptors.request((request) => {
  request.headers.set('X-Request-Source', 'billing');
  return request;
}, { priority: 100, owner: 'billing', tags: ['auth'] });

client.interceptors.response((response) => {
  return response;
});

client.interceptors.error((error) => {
  if (error.code === 'HTTP_CIRCUIT_OPEN') return { recovered: true };
  throw error;
});

client.interceptors.eject(requestInterceptor);
```

Supported phases are `request`, `attempt`, `redirect`, `response`, `error`, and `cache`. Interceptors support priority, tags, ownership, conditional execution, ejection, one-shot behavior, and production freezing.

## Resilience

Retries are classified by method, status, transport code, body replayability, delivery state, total deadline, and idempotency key. The runtime includes:

- Exponential backoff with jitter
- `Retry-After` support
- Per-origin retry budgets
- Per-origin circuit breakers
- Global and per-origin concurrency bulkheads
- Bounded priority queues
- One total deadline across queueing, redirects, retries, and decoding

For a non-idempotent operation, provide an idempotency key before enabling retries:

```js
await client
  .pending()
  .idempotencyKey(operationId)
  .retry(2, 100)
  .post('/payments', payload);
```

## HTTP caching

```js
const response = await client.get('https://api.example.com/catalog', {
  cache: {
    enabled: true,
    defaultTtlMs: 30_000,
    staleIfErrorMs: 60_000,
    staleWhileRevalidateMs: 15_000,
  },
});
```

The built-in cache understands `Cache-Control`, `Expires`, `ETag`, `Last-Modified`, `Vary`, conditional revalidation, stale-if-error, bounded entry sizes, LRU-style eviction, and in-flight request coalescing. Authenticated and `Set-Cookie` responses are not cached unless explicitly enabled.

A `RawNodeCacheAdapter` is available for integration with the RawNode Cache module.

## Security profiles

Profiles provide additive behavior:

| Profile | Purpose |
|---|---|
| `compat` | Existing behavior and local-development compatibility |
| `enterprise` | Bounded queues, typed errors, resilience, and observability |
| `production` | Safe network defaults, frozen mutation, circuits, and redaction |
| `strict` | Reject ambiguous and unsafe behavior |

Production security includes protocol/host/port policy, private-network controls, DNS validation, resolved-address pinning, redirect revalidation, credential stripping across origins, URL/header/body limits, decompression limits, and central secret redaction.

Local services must be explicitly allowed under production profiles:

```js
const client = createHttpClient({
  profile: 'production',
  security: {
    allowedHosts: ['127.0.0.1'],
    allowPrivateNetworks: true,
    allowLoopback: true,
  },
});
```

## Testing and fakes

```js
import { createHttpClient, FakeTransport, HttpRecorder } from '@rawnodejs/axios';

const fake = new FakeTransport({ preventStray: true })
  .fake('https://api.example.com/users/*', {
    status: 200,
    body: { id: 42, name: 'Ada' },
    headers: { 'content-type': 'application/json' },
  });

const client = createHttpClient({
  profile: 'compat',
  transport: fake,
  transportName: 'fake',
});

const recorder = new HttpRecorder(client);
await client.get('https://api.example.com/users/42');

fake.assertSent((request) => request.url.pathname === '/users/42');
console.log(recorder.all());

recorder.close();
await client.close();
```

Fake sequences can emit responses, delays, timeouts, and failures. Stray network requests can be forbidden, and sent-request assertions are first-party.

## Observability

```js
console.log(client.health.check());
console.log(client.diagnostics());
console.log(client.metrics.snapshot());
console.log(client.metrics.prometheus());
```

The runtime emits bounded-label metrics, lifecycle events, redacted flight-recorder entries, and Node `diagnostics_channel` messages on:

- `rawnode.axios.request`
- `rawnode.axios.response`
- `rawnode.axios.retry`
- `rawnode.axios.error`

## RawNode framework integration

```js
import { AxiosServiceProvider } from '@rawnodejs/axios/integrations';

app.register(AxiosServiceProvider);

const response = await app
  .axios('payments')
  .acceptJson()
  .post('/charges', payload);
```

The provider binds:

- `axios.manager`
- `axios`
- `axios.client`
- `http.client`
- `http`
- `axios.metrics`
- `axios.health`
- `axios.cache`
- `axios.security`
- `axios.interceptors`

It also registers `axios:doctor`, `axios:clients`, and `axios:pools` console commands and closes owned resources during framework teardown.

## V1 compatibility

```js
const Axios = require('@rawnodejs/axios');
const axios = new Axios();

axios.POST('http://127.0.0.1:3000/register', payload);
axios.on('POST', (data) => console.log(data));
```

The package root preserves the original CommonJS constructor and the independent eager `axios` and `app` instances. The legacy class remains a `Transform` and retains all 88 captured methods. Legacy HTTP methods now delegate to the canonical enterprise engine while preserving data-only promises, callbacks, and historical event names.

See [COMPATIBILITY.md](./COMPATIBILITY.md) and [UPGRADE.md](./UPGRADE.md).

## CLI

```bash
rawnode-axios doctor --profile production
rawnode-axios config --profile enterprise
rawnode-axios clients
rawnode-axios request https://example.com --method GET
rawnode-axios bench --iterations 1000 --concurrency 25
```

Sensitive configuration is redacted from diagnostics.

## Validation

```bash
npm run check
npm test
npm run check:types
npm run doctor
npm run bench
```

The validation suite covers compatibility, package exports, configuration, security, real HTTP integration, retries, redirects, compression, cancellation, body limits, streaming, caching, coalescing, fakes, pooling, and legacy behavior.

## License

MIT
