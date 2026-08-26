# Recipes

## Authenticate during connection setup

```js
import { HandshakeAuthenticator } from 'rawnode-tcp/security';

const auth = new HandshakeAuthenticator({
  required: true,
  timeoutMs: 3_000,
  resolver: async (_rawSocket, { signal, hello }) => {
    return tokens.verify(hello.token, { signal });
  },
});

io.use(async (socket, next) => {
  socket.data.principal = await auth.authenticate(socket.raw, socket.context);
  await next();
});
```

## Authorize an event

```js
io.handle('billing:refund', refundHandler, {
  policy: async ({ socket, data }) => {
    return permissions.allows(socket.data.principal, 'billing.refund', data.orderId);
  },
  timeoutMs: 5_000,
});
```

## Tenant-aware rooms

```js
io.on('connection', async (socket) => {
  const tenant = socket.context.tenantId;
  await socket.joinAsync(`tenant:${tenant}:updates`);
});

io.to('tenant:acme:updates').emit('orders:changed', { id: '42' });
```

## Request cancellation

```js
const controller = new AbortController();
const request = client.request('reports:build', input, {
  signal: controller.signal,
  timeoutMs: 30_000,
});

controller.abort(new Error('user navigated away'));
await request;
```

For negotiated V3 peers, application cancellation may also be sent with `client.cancel(messageId)`.

## Stream a file over RPC

```js
router.get('/downloads/:name', async (req, res) => {
  await res.sendFile(`/srv/downloads/${req.params.name}`, {
    contentType: 'application/octet-stream',
    chunkSize: 64 * 1024,
  });
});
```

Validate and constrain file paths before passing them to `sendFile()`.

## Multi-host transient broadcast

```js
import { ClusterManager, RedisPubSubTransport } from 'rawnode-tcp/cluster';

const transport = new RedisPubSubTransport(rawnodeRedis, {
  channel: 'rawnode:tcp:cluster',
  namespace: 'orders-production',
  maxBytes: 1024 * 1024,
});

const cluster = new ClusterManager({ transports: [transport] });
await cluster.start();
await cluster.publish('room.emit', { room: 'orders', event: 'changed', data: { id: '42' } });
```

## Durable at-least-once work

```js
import { RedisStreamTransport } from 'rawnode-tcp/cluster';

const durable = new RedisStreamTransport(rawnodeRedis, {
  stream: 'rawnode:tcp:jobs',
  group: 'tcp-workers',
  namespace: 'orders-production',
  maxAttempts: 5,
});

await durable.consume(async (payload, envelope) => {
  await jobs.handleIdempotently(envelope.id, payload);
});
```

Handlers must tolerate duplicate delivery.

## Same secure port for HTTPS and TCP

```js
const secure = new SecureHybridServer(io, httpHandler, null, { key, cert }, {
  profile: 'enterprise',
  server: { port: 7443, host: '0.0.0.0' },
  alpnProtocols: ['http/1.1', 'rawnode-tcp/2'],
});

await secure.listenAsync();
```

## Attach a preaccepted stream

```js
const adapter = new DuplexStreamAdapter(io, { profile: 'enterprise' });
await adapter.attach(stream, {
  remoteAddress: peer.address,
  tenantId: peer.tenantId,
  metadata: { source: 'edge-handoff' },
});
```

## Export Prometheus text

```js
const text = io.metrics.toPrometheus();
```

Labels are bounded automatically. Prefer stable dimensions such as operation class and status, not raw connection IDs.

## Frame fuzzing

```js
import { FrameFuzzer } from 'rawnode-tcp/testing';

const fuzzer = new FrameFuzzer({ seed: 42 });
for (const chunk of fuzzer.fragment(frame)) parser.push(chunk);
```
