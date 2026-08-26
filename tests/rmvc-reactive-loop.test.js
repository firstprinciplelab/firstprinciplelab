'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';

import { signal, effect } from '../resources/assets/js/reactive/libs/reactivity.js';
import { createReactiveMap } from '../resources/assets/js/reactive/libs/reactive-map.js';
import { createStore } from '../resources/assets/js/reactive/core/Store.js';

function createIsolatedStore() {
  return createStore({
    id: `rmvc-loop-test-${Date.now()}-${Math.random()}`,
    profile: 'enterprise',
    defaults: { projectCount: 0, theme: 'dark' },
    app: { persist: false, broadcast: false },
    ui: { maxItems: 32, maxBytes: 1024 * 1024 },
    models: { persist: false, broadcast: false, maxItems: 32 },
    vault: false,
  });
}

test('Store mutation inside an effect does not create a telemetry feedback loop', async () => {
  const store = createIsolatedStore();
  const source = signal(1);
  let runs = 0;
  let dispose = null;

  dispose = effect(() => {
    source();
    runs++;

    // The guard prevents an old broken implementation from hanging the test
    // process forever while still exposing the regression deterministically.
    if (runs > 8) {
      dispose?.();
      return;
    }

    store.set('projectCount', 1);
  });

  await sleep(40);
  dispose?.();

  assert.equal(runs, 1);
  assert.equal(store.get('projectCount'), 1);
  await store.close('test complete');
});

test('imperative Store.get() remains untracked while Store.select() stays reactive', async () => {
  const store = createIsolatedStore();
  const selectedTheme = store.select('theme');
  let snapshotRuns = 0;
  let selectedRuns = 0;

  const stopSnapshot = effect(() => {
    snapshotRuns++;
    store.get('theme');
  });

  const stopSelected = effect(() => {
    selectedRuns++;
    selectedTheme();
  });

  await sleep(20);
  store.set('theme', 'light');
  await sleep(20);

  stopSnapshot();
  stopSelected();

  assert.equal(snapshotRuns, 1);
  assert.equal(selectedRuns, 2);
  await store.close('test complete');
});

test('ReactiveMap event observers cannot contaminate the caller effect graph', async () => {
  const map = createReactiveMap([], {
    persist: false,
    crossTab: false,
  });

  const observerState = signal(0);
  let runs = 0;

  map.on('set', () => {
    observerState();
  });

  const dispose = effect(() => {
    runs++;
    map.set('projectCount', 1);
  });

  await sleep(20);
  observerState.set(1);
  await sleep(20);
  dispose();

  assert.equal(runs, 1);
  map.close?.();
});
