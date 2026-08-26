# Anchor / Action / Payload Installation Guide

Every example README embeds every example file using the required format. New files use the exact non-existent-file anchor; framework modifications use exact source blocks from `reference/`.

## Counter component

**File**: `app/Http/Live/Counter.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import { LiveComponent, action } from '#live';

export default class Counter extends LiveComponent {
  static key = 'counter';
  static view = 'live.counter';
  static explicitActions = true;
  static actions = { increment: action(), decrement: action(), reset: action() };

  async mount(props = {}) {
    await super.mount({ count: Number(props.count || 0), step: Number(props.step || 1) });
  }

  increment() { this.state.count += this.state.step; }
  decrement() { this.state.count -= this.state.step; }
  reset() { this.state.count = 0; }
}
```

## Route insertion

**File**: `routes/web.js`

**Anchor**: Locate this exact line:

```js
import { Router } from '#Router';
```

**Action**: Insert after it:

**Payload**:

```js
import Counter from '#Live/Counter.js';

Router.live('/examples/counter', Counter, {
  name: 'examples.counter',
  page: true,
  sdspa: true,
  title: 'RawNode Live Counter',
  props: { count: 0, step: 1 },
});
```

The complete source-specific presentations are in `examples/live/*/README.md`.
