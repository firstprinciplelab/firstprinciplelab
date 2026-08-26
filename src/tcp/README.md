# RawNode TCP

`rawnode-tcp` is RawNode's zero-dependency TCP, TLS, RPC, and hybrid transport. It keeps the direct `node:net` and `node:tls` execution path while adding bounded flow control, negotiated protocol capabilities, graceful lifecycle management, authentication hooks, distributed transports, metrics, diagnostics, framework integration, and first-party testing tools.

The historical public API remains available:

```js
import {
  RawNodeServer,
  SecureRawNodeServer,
  SocketSkin,
  ExpressSkin,
  startCluster,
} from 'rawnode-tcp';
```

The enterprise APIs are additive. Existing V1/V2 framing, object and array event envelopes, callback acknowledgements, rooms, Express-style RPC, plain TCP, TLS, cluster IPC, and the original client fields remain supported.

## Requirements

- Node.js 20 or newer
- ESM
- No runtime, optional, or peer dependencies

## Socket-style server

```js
import { RawNodeServer, SocketSkin } from 'rawnode-tcp';

const io = new SocketSkin({
  profile: 'enterprise',
  compression: { enabled: true },
  heartbeat: { enabled: true },
});

io.use(async (socket, next) => {
  socket.data.connectedAt = Date.now();
  await next();
});

io.handle('users:find', async (_socket, payload, ack, context) => {
  if (context.signal.aborted) return;
  await ack?.({ id: payload.id, name: 'RawNode User' });
}, {
  timeoutMs: 5_000,
  schema: {
    type: 'object',
    required: ['id'],
    properties: { id: { type: 'string', maxLength: 128 } },
  },
});

io.on('connection', (socket) => {
  socket.join('public');
  socket.emit('server:ready', { connectionId: socket.id });
});

const server = new RawNodeServer(io, {
  profile: 'enterprise',
  server: { host: '127.0.0.1', port: 7070 },
});

await server.listenAsync();
```

## Production client

```js
import { TcpClient } from 'rawnode-tcp';

const client = new TcpClient('127.0.0.1', 7070, {
  reconnect: {
    enabled: true,
    maxAttempts: 20,
    minDelayMs: 100,
    maxDelayMs: 10_000,
    jitter: 0.2,
  },
  compression: { enabled: true },
  heartbeat: { enabled: true },
  maxOfflineQueueBytes: 4 * 1024 * 1024,
});

client.on('server:ready', (message) => {
  console.log(message.connectionId);
});

await client.connectAsync();

const user = await client.request('users:find', { id: '42' }, {
  timeoutMs: 3_000,
});

await client.close({ drain: true });
```

Client sends are ordered, acknowledgements are bounded, reconnect delays are jittered, offline buffering has byte and item ceilings, and caller cancellation releases admission immediately.

## Express-style TCP RPC

```js
import { RawNodeServer, ExpressSkin, RpcClient } from 'rawnode-tcp';

const router = new ExpressSkin({ profile: 'enterprise' });

router.group({ prefix: '/api', name: 'api.' }, (routes) => {
  routes.get('/health', async (_req, res) => {
    await res.jsonAsync({ ok: true });
  }).name('health');

  routes.get('/files/*path', async (req, res) => {
    await res.jsonAsync({ path: req.params.path });
  }).name('files');
});

const server = new RawNodeServer(router, {
  profile: 'enterprise',
  server: { host: '127.0.0.1', port: 7071 },
});

await server.listenAsync();

const client = new RpcClient('127.0.0.1', 7071);
await client.connectAsync();
const response = await client.get('/api/health');
```

Routes support groups, prefixes, names, reverse URL generation, constrained parameters, true catch-all wildcards, route middleware, custom not-found handlers, and error boundaries. `Response.sendFile()` streams through the transport backpressure contract rather than buffering an entire file.

## TLS and secure hybrid mode

```js
import { readFile } from 'node:fs/promises';
import { SecureHybridServer, SocketSkin } from 'rawnode-tcp';

const [key, cert] = await Promise.all([
  readFile('./certs/server.key'),
  readFile('./certs/server.crt'),
]);

const io = new SocketSkin({ profile: 'enterprise' });

const server = new SecureHybridServer(
  io,
  (req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
  },
  null,
  { key, cert },
  {
    profile: 'enterprise',
    server: { host: '0.0.0.0', port: 7443 },
    alpnProtocols: ['http/1.1', 'rawnode-tcp/2'],
    sessionResumption: { enabled: true },
  },
);

await server.listenAsync();
```

After TLS is established, decrypted bytes are classified as HTTP or framed RawNode TCP, allowing both protocols on one secure port. TLS support includes mTLS policy, ALPN, SNI contexts, bounded session caching, certificate diagnostics, ticket-key rotation hooks, and live secure-context replacement.

## Named connections and RawNode integration

```js
import { TcpManager } from 'rawnode-tcp';

const tcp = new TcpManager({
  default: 'events',
  connections: {
    events: {
      profile: 'enterprise',
      type: 'server',
      host: '0.0.0.0',
      port: 7070,
    },
    internal: {
      profile: 'enterprise',
      type: 'secure',
      host: '0.0.0.0',
      port: 7443,
      tls: {
        key: './certs/internal.key',
        cert: './certs/internal.crt',
      },
    },
  },
});

await tcp.listen('events');
await tcp.listen('internal');
```

`TcpServiceProvider` registers `tcp.manager`, `tcp`, `tcp.router`, `tcp.server`, `tcp.client`, `tcp.listen`, `tcp.health`, and `tcp.metrics`. It also installs `app.tcp()`, `app.tcpServer()`, `app.tcpClient()`, the `Tcp` facade, lifecycle event bridging, and tagged console commands.

## Compatibility and enterprise profiles

```js
new RawNodeServer(io, { profile: 'compat' });
new RawNodeServer(io, { profile: 'enterprise' });
```

`compat` retains historical behavior while adding corrected lifecycle and protocol handling. `enterprise` enables finite connection, ingress, outbound, acknowledgement, room, rate, compression, and global memory limits together with observability.

Production applications should start with `enterprise` and size limits from measured payloads, connection counts, and service-level objectives. See [Configuration](docs/CONFIGURATION.md) and [Operations](docs/OPERATIONS.md).

## End-to-end backpressure

RawNode TCP bounds all major queues:

- Parser frame size and frames per push
- Per-connection ingress frames and bytes
- Per-connection outbound items and bytes
- Node socket `writableLength`
- Global transport-buffer memory
- Compression concurrency and backlog
- JSON worker jobs and bytes
- Pending acknowledgements
- Client offline queue items and bytes
- Cluster envelope bytes and deduplication state
- Metric label cardinality and flight-recorder history

When the ingress high-water mark is reached, the socket is paused. It resumes only after the low-water mark is crossed. Reliable/RPC traffic defaults to disconnecting on hard overflow rather than silently losing ordered messages.

## Protocols

- **V1**: legacy compatibility framing
- **V2**: five-byte length/type framing used by the existing module
- **V3**: negotiated additive framing with flags, codecs, correlation, streams, cancellation, deadlines, compression markers, and checksum support

V3 is never sent to a peer that did not negotiate it. Typed compression removes ambiguity: uncompressed JSON remains JSON, and compressed JSON is explicitly marked. Legacy compression mode remains available for older peers.

## Distributed operation

The cluster layer provides:

- Lazy, namespaced Node IPC transport
- Injected RawNode Redis Pub/Sub transport for transient multi-host fan-out
- Injected RawNode Redis Streams transport for durable at-least-once consumption
- Envelope versioning, expiry, tenant metadata, payload bounds, deduplication, acknowledgements, retry accounting, and dead-letter streams
- Distributed presence with TTL-based membership

The Redis transports accept an existing RawNode Redis client; they do not add a dependency or secretly create an unrelated client.

## Externally accepted streams

```js
import { DuplexStreamAdapter, SocketSkin } from 'rawnode-tcp';

const adapter = new DuplexStreamAdapter(new SocketSkin({ profile: 'enterprise' }), {
  profile: 'enterprise',
});

await adapter.attach(preacceptedDuplexStream, {
  id: 'handoff-42',
  remoteAddress: '203.0.113.20',
  tenantId: 'acme',
});
```

This supports listener handoff, tunnels, edge-compatible bidirectional streams, supervisors, and serverless runtimes that expose a preconnected duplex stream.

## CLI

```text
rawnode-tcp doctor --json
rawnode-tcp config:check --profile enterprise --json
rawnode-tcp protocol --json
rawnode-tcp probe 127.0.0.1 7070 --json
rawnode-tcp bench --iterations 10000 --concurrency 64 --json
```

Framework commands include `tcp:doctor`, `tcp:routes`, `tcp:events`, `tcp:connections`, `tcp:bench`, `tcp:protocol`, `make:tcp-controller`, `make:tcp-handler`, `make:tcp-middleware`, and `make:tcp-policy`.

## Stable package subpaths

The package publishes dedicated ESM and type surfaces for servers, secure and hybrid transports, clients, RPC, socket and Express skins, protocol, flow control, runtime, security, cluster transports, observability, configuration, framework integration, testing, console commands, legacy framing, and the duplex stream adapter.

## Operational safety

- Do not enable PROXY protocol unless the immediate upstream is trusted and configured to send it.
- Treat transient Pub/Sub delivery as at-most-once.
- Treat Redis Stream delivery as at-least-once and make handlers idempotent.
- Do not log raw frames or authentication payloads.
- Set TLS verification, SNI, mTLS, and certificate rotation policies explicitly.
- Exercise real deployment kernels, load balancers, Redis topology, and certificate chains before rollout.

See [Security](SECURITY.md), [Migration](MIGRATION.md), [Compatibility](COMPATIBILITY.md), and [Validation](VALIDATION.md).
