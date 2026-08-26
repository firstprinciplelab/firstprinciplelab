# Migration to RawNode TCP 2.0 Enterprise

## Compatibility policy

The upgrade is additive. The following historical imports remain available:

```js
import {
  RawNodeServer,
  SecureRawNodeServer,
  SocketSkin,
  ExpressSkin,
  startCluster,
} from 'rawnode-tcp';
```

Existing V1/V2 frames, object and array event envelopes, callback ACKs, room APIs, Express-style routes, client constructor shape, and plain/TLS listeners remain supported.

## Recommended rollout

### 1. Pin compatibility behavior

```js
const server = new RawNodeServer(io, {
  profile: 'compat',
  // existing options
});
```

Run the new contract suite against current clients before changing operational limits.

### 2. Enable observability

```js
const io = new SocketSkin({
  profile: 'compat',
  observability: { enabled: true },
});
```

Measure frame sizes, queue depth, ACK latency, handler duration, compression ratio, and connection counts.

### 3. Move to enterprise limits

```js
const server = new RawNodeServer(io, {
  profile: 'enterprise',
  flow: {
    maxGlobalBufferedBytes: 512 * 1024 * 1024,
  },
});
```

Size limits from observed production traffic rather than removing them.

### 4. Enable typed compression

Upgrade servers first, then clients. Compression is capability-negotiated, so peers that do not advertise typed compression remain on legacy or uncompressed framing.

```js
const io = new SocketSkin({
  profile: 'enterprise',
  compression: { enabled: true },
});
```

### 5. Adopt graceful lifecycle

Replace callback-only shutdown with awaited close:

```js
await server.close({ graceful: true, timeoutMs: 10_000 });
await client.close({ drain: true });
```

Repeated close calls return the same operation.

## Corrected behaviors

The enterprise release fixes several edge cases that should be considered intentional corrections:

- TLS state is initialized before the underlying TLS server is created.
- Small JSON frames remain valid after compression negotiation.
- Worker parsing never transfers shared frame backing memory.
- Asynchronous Express middleware and handlers are awaited.
- Missing files return an actual 404 response.
- File streams respect outbound backpressure.
- Socket output bytes are counted once.
- Room gauges are updated after membership removal.
- Hybrid classification preserves the entire first packet.
- Authentication timeout is enforced even when a resolver ignores cancellation.
- Heartbeat timeout callbacks are single-shot.

None of these corrections require a wire-format change for existing V1/V2 peers.

## Client migration

The original constructor remains valid:

```js
const client = new TcpClient('127.0.0.1', 7070);
```

New client features are optional:

```js
const client = new TcpClient('127.0.0.1', 7070, {
  reconnect: true,
  heartbeat: { enabled: true },
  compression: { enabled: true },
});
```

After an intentional `close()`, reopening is explicit:

```js
await client.connectAsync({ reopen: true });
```

This prevents accidental resurrection of a resource that application teardown already owns.

## Framework migration

Applications may continue constructing servers directly. To adopt named resources, register `TcpServiceProvider` and move configuration into `config/tcp.js`. The provider does not start a listener unless `tcp.autoStart` is enabled.

## Cluster migration

Same-host IPC remains available. Multi-host distribution now accepts an existing RawNode Redis client through `RedisPubSubTransport` or `RedisStreamTransport`.

Do not represent Pub/Sub as durable delivery. Redis Stream handlers must tolerate duplicate delivery.

## Type migration

The package now publishes first-party declarations for every documented subpath. Existing JavaScript consumers require no changes. TypeScript consumers should prefer the stable package subpaths rather than internal relative paths.
