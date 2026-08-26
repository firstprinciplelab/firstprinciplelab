# Local State, Commands, Ownership, Patching, Reactive Integration, and Companions

**Source-verified** · **Test-verified** · **Executed in this response** · **Browser integration** · **Real-browser validation required**

**Coverage:** Examples 31–32 and 39–41

## Purpose

Shows server, local, and optimistic state separation; ownership boundaries; safe commands; patching; and companion components.

## Level

Advanced

## Runtime

Browser; RawNode Reactive; DOM; test

## Prerequisites

The package root with native ESM enabled; Node.js 22 or newer for the executable tests; no external npm packages. Browser scenarios additionally require the published Live and RawSocketClient asset graphs and the active Live layout.

## Directory Structure

```text
23-reactive-integration/
├── app/Http/Live/HybridSearch.js
├── browser/HybridSearchCompanion.js
├── browser/local-state.js
├── tests/reactive.test.js
```

## Complete Files

**File**: `examples/live/23-reactive-integration/app/Http/Live/HybridSearch.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict'; import { LiveComponent,action } from '#live';
export default class HybridSearch extends LiveComponent { static key='hybrid-search'; static explicitActions=true; static actions={search:action()}; async mount(){await super.mount({query:'',results:[]});} search(query){this.state.query=String(query).slice(0,120);this.state.results=this.state.query?[{id:'1',title:`Server result for ${this.state.query}`}]:[];} async renderInner(){return `<section data-rn-owner="hybrid"><input data-local-filter><ul>${this.state.results.map(item=>`<li>${item.title}</li>`).join('')}</ul></section>`;} }
```
**File**: `examples/live/23-reactive-integration/browser/HybridSearchCompanion.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import { LiveClientComponent } from '#reactive/live';
export default class HybridSearchCompanion extends LiveClientComponent {
  static serverComponent='hybrid-search';
  static serverActions=['search'];
  async mount(){ await super.mount(); this.local={open:false,draft:''}; }
  toggle(){this.local.open=!this.local.open;}
  async commit(){return await this.live.call('search',[this.local.draft]);}
  reconcileServer(serverState){this.serverState=serverState;}
}
```
**File**: `examples/live/23-reactive-integration/browser/local-state.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import { signal, computed, effect, batch } from '#reactivity';
import domx from '#domx';
export function mountLocalPanel(root, RawNode) {
  const selectedTab=signal('overview'); const filter=signal(''); const visibleCount=computed(()=>filter().trim().length);
  const stop=effect(()=>{ root.querySelector('[data-selected-tab]')?.setAttribute('data-selected-tab',selectedTab()); root.querySelector('[data-filter-length]')?.replaceChildren?.(String(visibleCount())); });
  const onClick=(event)=>{const tab=event.target.closest?.('[data-tab]')?.getAttribute('data-tab');if(tab)batch(()=>selectedTab(tab));};
  root.addEventListener('click',onClick);
  const input=root.querySelector('[data-local-filter]'); const onInput=()=>{filter(input.value);RawNode.setLocalState(root,'filter',input.value);}; input?.addEventListener('input',onInput);
  domx?.(root);
  return ()=>{stop();root.removeEventListener('click',onClick);input?.removeEventListener('input',onInput);};
}
```
**File**: `examples/live/23-reactive-integration/tests/reactive.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { LiveReactiveAdapter } from '#rawnode-live/browser';

function signal(initial) {
  let current = initial;
  function accessor(...args) { if (args.length) current = args[0]; return current; }
  accessor.set = (value) => { current = value; return current; };
  return accessor;
}

test('Reactive adapter keeps local state separate from projected server state', async () => {
  const graph = { resolve: () => ({ id: 'c1', root: {} }), get: () => ({ id: 'c1', root: {} }) };
  const capabilities = { load: async () => ({ signal, computed: (fn) => fn, effect: () => () => {}, batch: (fn) => fn() }) };
  const adapter = new LiveReactiveAdapter({ graph, capabilities });
  const record = await adapter.attach('c1', { local: { tab: 'a' } });
  await adapter.setLocalState('c1', 'tab', 'b');
  assert.equal((await adapter.localState('c1')).tab, 'b');
  adapter.project('c1', { authorized: true });
  assert.equal(record.server().authorized, true);
  assert.equal(record.local().authorized, undefined, 'server projection does not overwrite local state');
  adapter.close();
});
```


## Run Commands

From the cookbook root:

```bash
node --test examples/live/23-reactive-integration/tests/reactive.test.js
```

For source and package-wide verification:

```bash
node tools/verify.mjs
```

## Expected Result

Local state changes without overwriting server projections. Reactive-owned and client-owned regions remain opaque to parent Live patches.

## Execution Flow

```text
browser directive or public API
    → Live operation identity
    → Live browser control plane
    → LiveClientTransport
    → canonical RawSocketClient
    → LiveProtocolRouter
    → snapshot and scope verification
    → operation ledger and scheduler
    → action middleware and validation
    → component mutation and render
    → acknowledgement and live_response
    → ownership-aware browser reconciliation
    → cleanup and diagnostics
```

## Failure Behavior

Reactive state never becomes authorization evidence. Browser commands are named and bounded; arbitrary JavaScript is not executed.

## Cleanup

The executable examples close every runtime, scheduler, store, browser coordinator, listener, timer, observer, upload task, or cluster subscription they create. Browser examples use component scope or navigation lifecycle disposal where available. Finite Console examples do not start transports.

## Production Notes

Use explicit actions, a non-empty Live secret, server-derived identity and tenant scope, bounded payloads, production room defaults, protected internal routes, deterministic asset publication, and the canonical `node raw serve` lifecycle. Enable Redis and clustering only after health, failure, and shutdown behavior have been validated in the target environment.

## Verification

This example is source-verified against the copied canonical RawNode Live v4.0.1 server/browser graph. Any package test listed above was executed during package construction. A browser integration label does not claim browser execution; scenarios marked **Real-browser validation required** must follow `docs/BROWSER-VALIDATION.md`.

## Validation Status

- Source API checked: yes
- JavaScript syntax checked: yes
- Node test included: yes
- Executed in package validation: yes
- Real-browser execution: not claimed
- External infrastructure execution: not claimed unless explicitly stated
