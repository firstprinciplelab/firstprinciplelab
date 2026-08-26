# RawNode testing

RawNode Test can boot a real RawNode application inside each file worker while keeping the package itself independent from any one framework installation.

## Application factory

```js
// tests/create-application.mjs
import { Application } from '../src/foundation/Application.js';

export async function createApplication({ options, signal }) {
  return new Application({ ...options, signal });
}
```

```js
// rawnode.test.mjs
export default defineConfig({
  rawnode: {
    enabled: true,
    scope: 'file',
    application: {
      module: './tests/create-application.mjs',
      export: 'createApplication',
      options: { environment: 'testing' },
    },
  },
});
```

The harness calls available `register()`, `boot()`, and `start()` methods. Cleanup calls available `teardown()`, `close()`, and `stop()` methods after protocol harnesses have closed.

## Application fixtures

When RawNode mode is enabled:

- `rawnode`: `RawNodeHarness`
- `app`: underlying application
- `container`
- `db` and `database`
- `redis`
- `cache`
- `auth`
- `session`
- `mailer`
- `events`
- `view`
- `logger`

Bindings return `null` when unavailable, allowing application-specific setup to remain explicit.

## HTTP

```js
test('returns a user', async ({ use }) => {
  const http = await use('http');
  const response = await http.get('/api/users/7');
  response.expectStatus(200).expectJson({ id: 7 });
}, { fixtures: ['http'] });
```

The harness owns an ephemeral server when given a handler and enforces response-size and request-timeout bounds.

## TCP and UDP

```js
const tcp = await use('tcp');
const reply = await tcp.exchange(Buffer.from('PING'));

const udp = await use('udp');
const packet = await udp.exchange('health');
```

Both harnesses use ephemeral loopback endpoints and deterministic cleanup.

## WebSocket

```js
const connect = await use('websocket');
const socket = connect('ws://127.0.0.1:3000/live');
await socket.send({ type: 'ping' });
expect(await socket.nextMessage({ timeout: 1000 })).toBeDefined();
```

The WebSocket harness uses the native runtime implementation or an explicitly supplied first-party implementation.

## Binding replacement

```js
const rawnode = await use('rawnode');
rawnode.replace('mailer', fakeMailer);
```

This uses the application container’s `instance()` or `bind()` primitive.
