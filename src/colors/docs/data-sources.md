# Data sources

Data sources isolate asynchronous acquisition from rendering. They are useful
for dashboards, charts, status panels, and plugins that need external or local
state without putting networking logic into the styling core.

## Custom source

```js
import { DataSource } from 'rawnode-colors/data-sources';

class QueueDepthSource extends DataSource {
  constructor(queue) {
    super();
    this.queue = queue;
  }

  async read({ signal } = {}) {
    signal?.throwIfAborted?.();
    return { depth: await this.queue.depth() };
  }
}

Colors.dataSources.set('queue-depth', new QueueDepthSource(queue));
const value = await Colors.dataSources.read('queue-depth');
```

## Lazy streams

`DataSource.stream()` does not begin reading until iteration starts. Streams
support an interval, finite read counts, `AbortSignal`, optional unref, and an
error decision callback.

```js
for await (const sample of source.stream({
  intervalMs: 1000,
  maxReads: 60,
  signal: controller.signal,
})) {
  dashboard.update(sample);
}
```

Abort listeners are removed after each wait, and no new read begins after
cancellation.

## HTTP sources

`HttpDataSource` uses primitive `node:http` and `node:https`. It applies request
and response byte limits, timeout and abort handling, bounded redirects, and
status validation.

`HttpJsonDataSource` accepts an injected Fetch-compatible function or the
platform `fetch`. It consumes response bodies incrementally under the byte cap
instead of calling an unbounded `text()` operation.

```js
import { HttpJsonDataSource } from 'rawnode-colors/data-sources';

const status = new HttpJsonDataSource({
  url: 'https://status.example.test/health',
  timeoutMs: 2000,
  maxBytes: 128 * 1024,
  requireJsonContentType: true,
  select: (body) => body.service,
});
```

The registry closes each unique source exactly once during runtime disposal.
Plugin-owned sources are removed only when the same installed instance is still
registered, preventing an older plugin disposer from deleting a replacement.
