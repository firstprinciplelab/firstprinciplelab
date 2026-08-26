# Testing

The `rawnode-colors/testing` entry point contains deterministic first-party test
doubles. Tests do not need a real TTY, real clock, or operating-system signal.

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { createColors } from 'rawnode-colors';
import { MemoryTTY, FakeClock } from 'rawnode-colors/testing';

 test('progress output', async () => {
  const tty = new MemoryTTY({ isTTY: true, columns: 80 });
  const colors = createColors({ stream: tty, forcedLevel: 3, legacy: false });
  const progress = colors.progress({ total: 2 });
  progress.start().tick();
  await progress.finish();
  assert.match(tty.output(), /100/);
  await colors.dispose();
});
```

Available utilities include memory TTY streams, output recorders, fake clocks,
fake terminals, deterministic random generators, resize simulation, and
backpressure simulation.

Recommended release tests cover:

- v1 public descriptor and behavior contracts
- color levels `0`–`3`
- ANSI, plain, HTML, and token parity
- grapheme width, slicing, truncation, wrapping, and multiline layout
- terminal control and hyperlink security fuzz cases
- backpressure, coalescing, signal ownership, and idempotent disposal
- plugin replacement and resource cleanup
- every package export and TypeScript declaration
