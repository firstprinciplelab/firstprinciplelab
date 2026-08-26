'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ReactiveComponent,
  ReactiveComponentRegistry,
  defineComponent,
} from '../../resources/assets/js/reactive/component/client/index.js';
import {
  createReactiveComponentDomHarness,
} from '../../resources/assets/js/reactive/testing/ReactiveComponentDomHarness.js';
import { batch } from '../../resources/assets/js/reactive/libs/reactivity.js';

async function fixture(t, options = {}) {
  const dom = createReactiveComponentDomHarness();
  const registry = new ReactiveComponentRegistry({ development: true, ...options });
  t.after(async () => {
    await registry.close({ reason: 'test' });
    dom.restore();
  });
  return { dom, registry };
}

class BaseCounter extends ReactiveComponent {
  static key = 'counter';
  static actions = ['increment', 'incrementAsync', 'reset'];
  static props = { count: { type: Number, default: 1 } };
  state(props) { return { count: props.count, disposed: false }; }
  computedState() { return { doubled: () => this.state.count * 2 }; }
  increment() { this.state.count += 1; return this.state.count; }
  async incrementAsync() { await new Promise((resolve) => setTimeout(resolve, 5)); this.state.count += 1; }
  reset() { this.state.count = 0; }
  render() {
    const root = this.host.ownerDocument.createElement('section');
    root.id = 'counter-root';
    const output = this.host.ownerDocument.createElement('output');
    output.setAttribute('data-ref', 'count');
    output.setAttribute('r-bind:text', 'count');
    const button = this.host.ownerDocument.createElement('button');
    button.setAttribute('data-ref', 'increment');
    button.setAttribute('r-on:click', 'increment');
    root.append(output, button);
    return root;
  }
}

test('1 component registration', async (t) => {
  const { registry } = await fixture(t);
  registry.register(BaseCounter);
  assert.equal(registry.has('counter'), true);
});

test('2 duplicate registration policy', async (t) => {
  const { registry } = await fixture(t);
  registry.register(BaseCounter);
  assert.throws(() => registry.register(BaseCounter), /already registered/);
  assert.equal(registry.register(BaseCounter, undefined, { duplicate: 'ignore' }), BaseCounter);
});

test('3 pure frontend component creation', async (t) => {
  const { dom, registry } = await fixture(t);
  registry.register(BaseCounter);
  const host = dom.createElement('div');
  dom.document.body.appendChild(host);
  const instance = await registry.mount('counter', host, { count: 2 });
  assert.ok(instance instanceof BaseCounter);
  assert.equal(instance.status, 'mounted');
});

test('4 initial state', async (t) => {
  const { dom, registry } = await fixture(t);
  registry.register(BaseCounter);
  const host = dom.createElement('div'); dom.document.body.appendChild(host);
  const instance = await registry.mount('counter', host, { count: 7 });
  assert.equal(instance.state.count, 7);
});

test('5 props and defaults', async (t) => {
  const { dom, registry } = await fixture(t);
  registry.register(BaseCounter);
  const host = dom.createElement('div'); dom.document.body.appendChild(host);
  const instance = await registry.mount('counter', host);
  assert.equal(instance.props.count, 1);
  await instance.setProps({ count: 9 });
  assert.equal(instance.props.count, 9);
});

test('6 computed values', async (t) => {
  const { dom, registry } = await fixture(t);
  registry.register(BaseCounter);
  const host = dom.createElement('div'); dom.document.body.appendChild(host);
  const instance = await registry.mount('counter', host, { count: 3 });
  assert.equal(instance._computed.get('doubled')(), 6);
  instance.state.count = 4;
  assert.equal(instance._computed.get('doubled')(), 8);
});

test('7 declared effects', async (t) => {
  const { dom, registry } = await fixture(t);
  let runs = 0;
  class EffectComponent extends BaseCounter { effects() { return [() => { this.state.count; runs += 1; }]; } }
  EffectComponent.key = 'effect-counter';
  registry.register(EffectComponent);
  const host = dom.createElement('div'); dom.document.body.appendChild(host);
  const instance = await registry.mount('effect-counter', host);
  await dom.flush();
  instance.state.count += 1;
  await dom.flush();
  assert.ok(runs >= 2);
});

test('8 batching', async (t) => {
  const { dom, registry } = await fixture(t);
  let runs = 0;
  class BatchComponent extends BaseCounter { effects() { return [() => { this.state.count; runs += 1; }]; } }
  BatchComponent.key = 'batch-counter';
  registry.register(BatchComponent);
  const host = dom.createElement('div'); dom.document.body.appendChild(host);
  const instance = await registry.mount('batch-counter', host);
  await dom.flush();
  const before = runs;
  batch(() => { instance.state.count += 1; instance.state.count += 1; });
  await dom.flush();
  assert.equal(runs, before + 1);
});

test('9 synchronous actions', async (t) => {
  const { dom, registry } = await fixture(t);
  registry.register(BaseCounter);
  const host = dom.createElement('div'); dom.document.body.appendChild(host);
  const instance = await registry.mount('counter', host);
  const result = await instance.dispatch('increment');
  assert.equal(result, 2);
  assert.equal(instance.state.count, 2);
});

test('10 asynchronous actions expose pending state', async (t) => {
  const { dom, registry } = await fixture(t);
  registry.register(BaseCounter);
  const host = dom.createElement('div'); dom.document.body.appendChild(host);
  const instance = await registry.mount('counter', host);
  const operation = instance.dispatch('incrementAsync');
  assert.equal(instance.pending(), true);
  await operation;
  assert.equal(instance.pending(), false);
  assert.equal(instance.state.count, 2);
});

test('11 action allowlists', async (t) => {
  const { dom, registry } = await fixture(t);
  registry.register(BaseCounter);
  const host = dom.createElement('div'); dom.document.body.appendChild(host);
  const instance = await registry.mount('counter', host);
  await assert.rejects(instance.dispatch('dispose'), /not exposed/);
});

test('12 unknown action rejection', async (t) => {
  const { dom, registry } = await fixture(t);
  class Missing extends ReactiveComponent { static key = 'missing'; static actions = ['notThere']; render() { return this.host.ownerDocument.createElement('div'); } }
  registry.register(Missing);
  const host = dom.createElement('div'); dom.document.body.appendChild(host);
  const instance = await registry.mount('missing', host);
  await assert.rejects(instance.dispatch('notThere'), /Unknown component action/);
});

test('13 lifecycle order', async (t) => {
  const { dom, registry } = await fixture(t);
  const order = [];
  class Lifecycle extends ReactiveComponent {
    static key = 'lifecycle';
    state() { return {}; }
    initialize() { order.push('initialize'); }
    beforeMount() { order.push('beforeMount'); }
    render() { order.push('render'); return this.host.ownerDocument.createElement('div'); }
    mount() { order.push('mount'); }
    mounted() { order.push('mounted'); }
    beforeUnmount() { order.push('beforeUnmount'); }
    unmount() { order.push('unmount'); }
    unmounted() { order.push('unmounted'); }
  }
  registry.register(Lifecycle);
  const host = dom.createElement('div'); dom.document.body.appendChild(host);
  const instance = await registry.mount('lifecycle', host);
  await instance.dispose();
  assert.deepEqual(order, ['initialize', 'beforeMount', 'render', 'mount', 'mounted', 'beforeUnmount', 'unmount', 'unmounted']);
});

test('14 lifecycle error handling', async (t) => {
  const { dom, registry } = await fixture(t);
  let handled = false;
  class Broken extends ReactiveComponent {
    static key = 'broken';
    state() { return {}; }
    render() { throw new Error('broken render'); }
    onError() { handled = true; }
  }
  registry.register(Broken);
  const host = dom.createElement('div'); dom.document.body.appendChild(host);
  await assert.rejects(registry.mount('broken', host), /broken render/);
  assert.equal(handled, true);
});

test('15 idempotent disposal', async (t) => {
  const { dom, registry } = await fixture(t);
  let calls = 0;
  class Disposable extends BaseCounter { async unmount() { calls += 1; } }
  Disposable.key = 'disposable';
  registry.register(Disposable);
  const host = dom.createElement('div'); dom.document.body.appendChild(host);
  const instance = await registry.mount('disposable', host);
  await Promise.all([instance.dispose(), instance.dispose()]);
  assert.equal(calls, 1);
});

test('16 event-listener cleanup', async (t) => {
  const { dom, registry } = await fixture(t);
  registry.register(BaseCounter);
  const host = dom.createElement('div'); dom.document.body.appendChild(host);
  const target = new EventTarget();
  let calls = 0;
  const instance = await registry.mount('counter', host);
  instance.listen(target, 'ping', () => { calls += 1; });
  target.dispatchEvent(new Event('ping'));
  await instance.dispose();
  target.dispatchEvent(new Event('ping'));
  assert.equal(calls, 1);
});

test('17 timer cleanup', async (t) => {
  const { dom, registry } = await fixture(t);
  registry.register(BaseCounter);
  const host = dom.createElement('div'); dom.document.body.appendChild(host);
  const instance = await registry.mount('counter', host);
  let calls = 0;
  instance.timer(() => { calls += 1; }, 2, { repeat: true });
  await new Promise((resolve) => setTimeout(resolve, 8));
  await instance.dispose();
  const after = calls;
  await new Promise((resolve) => setTimeout(resolve, 8));
  assert.equal(calls, after);
});

test('18 effect cleanup', async (t) => {
  const { dom, registry } = await fixture(t);
  registry.register(BaseCounter);
  const host = dom.createElement('div'); dom.document.body.appendChild(host);
  const instance = await registry.mount('counter', host);
  let runs = 0;
  instance.createEffect(() => { instance.state.count; runs += 1; });
  await dom.flush();
  await instance.dispose();
  const before = runs;
  assert.throws(() => {
    instance.state.count += 1;
  }, /cannot change after disposal/);
  await dom.flush();
  assert.equal(runs, before);
});

test('19 observer cleanup', async (t) => {
  const { dom, registry } = await fixture(t);
  registry.register(BaseCounter);
  const host = dom.createElement('div'); dom.document.body.appendChild(host);
  const instance = await registry.mount('counter', host);
  let disconnected = 0;
  instance.observe({ observe() {}, disconnect() { disconnected += 1; } }, host);
  await instance.dispose();
  assert.equal(disconnected, 1);
});

test('20 child component cleanup', async (t) => {
  const { dom, registry } = await fixture(t);
  class Child extends ReactiveComponent { static key = 'child'; state() { return {}; } render() { return this.host.ownerDocument.createElement('span'); } }
  class Parent extends ReactiveComponent {
    static key = 'parent';
    state() { return {}; }
    render() { const child = this.host.ownerDocument.createElement('div'); child.setAttribute('data-rn-component', 'child'); return child; }
  }
  registry.register(Child); registry.register(Parent);
  const host = dom.createElement('div'); dom.document.body.appendChild(host);
  const parent = await registry.mount('parent', host);
  await dom.flush();
  assert.equal(registry.instancesById.size, 2);
  await parent.dispose();
  assert.equal(registry.instancesById.size, 0);
});

test('21 keyed rendering preserves focused nodes', async (t) => {
  const { dom, registry } = await fixture(t);
  class Keyed extends ReactiveComponent {
    static key = 'keyed'; static actions = [];
    state() { return { label: 'first' }; }
    render() {
      const root = this.host.ownerDocument.createElement('section');
      const input = this.host.ownerDocument.createElement('input');
      input.id = 'stable-input'; input.setAttribute('data-rn-key', 'input'); input.value = this.state.label;
      root.appendChild(input); return root;
    }
  }
  registry.register(Keyed);
  const host = dom.createElement('div'); dom.document.body.appendChild(host);
  const instance = await registry.mount('keyed', host);
  const input = host.querySelector('#stable-input'); input.focus();
  instance.state.label = 'second'; await instance.requestUpdate();
  assert.equal(host.querySelector('#stable-input'), input);
  assert.equal(dom.document.activeElement, input);
});

test('22 declarative auto-mounting', async (t) => {
  const { dom, registry } = await fixture(t);
  registry.register(BaseCounter);
  const host = dom.createElement('div', { 'data-rn-component': 'counter', 'data-rn-props': '{"count":4}' });
  dom.document.body.appendChild(host);
  await registry.boot({ root: dom.document });
  assert.equal(registry.instance(host).state.count, 4);
});

test('23 duplicate mount prevention', async (t) => {
  const { dom, registry } = await fixture(t);
  registry.register(BaseCounter);
  const host = dom.createElement('div'); dom.document.body.appendChild(host);
  const first = await registry.mount('counter', host);
  const second = await registry.mount('counter', host);
  assert.equal(first, second);
  assert.equal(registry.metrics.snapshot().counters.duplicateMountsPrevented, 1);
});

test('24 nested component behavior', async (t) => {
  const { dom, registry } = await fixture(t);
  class Child extends ReactiveComponent { static key = 'nested-child'; state() { return {}; } render() { const n = this.host.ownerDocument.createElement('span'); n.textContent = 'child'; return n; } }
  class Parent extends ReactiveComponent { static key = 'nested-parent'; state() { return {}; } render() { const n = this.host.ownerDocument.createElement('div'); n.setAttribute('data-rn-component', 'nested-child'); return n; } }
  registry.register(Child); registry.register(Parent);
  const host = dom.createElement('div'); dom.document.body.appendChild(host);
  const parent = await registry.mount('nested-parent', host);
  await dom.flush();
  assert.equal(parent.children.size, 1);
});

test('25 SDSPA remount behavior', async (t) => {
  const { dom, registry } = await fixture(t);
  registry.register(BaseCounter);
  await registry.boot({ root: dom.document });
  const container = dom.createElement('main'); dom.document.body.appendChild(container);
  const host = dom.createElement('div', { 'data-rn-component': 'counter' }); container.appendChild(host);
  dom.document.dispatchEvent(new CustomEvent('raw:page', { detail: { container } }));
  await dom.flush(5);
  assert.ok(registry.instance(host));
  container.remove();
  await registry.disposeDisconnected();
  assert.equal(registry.instancesById.size, 0);
});

test('26 observability snapshot', async (t) => {
  const { dom, registry } = await fixture(t);
  registry.register(BaseCounter);
  const host = dom.createElement('div'); dom.document.body.appendChild(host);
  await registry.mount('counter', host);
  const snapshot = registry.snapshot();
  assert.equal(snapshot.registered, 1);
  assert.equal(snapshot.activeInstances, 1);
  assert.equal(snapshot.metrics.counters.mounts, 1);
});

test('27 defineComponent object form', async (t) => {
  const { dom, registry } = await fixture(t);
  const Defined = defineComponent({ key: 'defined', state: { value: 1 }, actions: ['add'], methods: { add() { this.state.value += 1; } }, render() { return this.host.ownerDocument.createElement('div'); } });
  registry.register(Defined);
  const host = dom.createElement('div'); dom.document.body.appendChild(host);
  const instance = await registry.mount('defined', host);
  await instance.dispatch('add');
  assert.equal(instance.state.value, 2);
});

test('43 aborting an action does not dispose or abort the owning component scope', async (t) => {
  const { dom, registry } = await fixture(t);

  class AbortableActionComponent extends ReactiveComponent {
    static key = 'abortable-action';
    static actions = ['slow'];
    state() { return { completed: false }; }
    async onError() {}
    async slow({ signal }) {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(resolve, 1_000);
        const onAbort = () => {
          clearTimeout(timer);
          reject(signal.reason || Object.assign(new Error('aborted'), { name: 'AbortError' }));
        };
        if (signal.aborted) onAbort();
        else signal.addEventListener('abort', onAbort, { once: true });
      });
      this.state.completed = true;
    }
    render() { return this.host.ownerDocument.createElement('div'); }
  }

  registry.register(AbortableActionComponent);
  const host = dom.createElement('div');
  dom.document.body.appendChild(host);
  const instance = await registry.mount('abortable-action', host);
  const operation = instance.dispatch('slow');
  await Promise.resolve();
  assert.equal(instance.abortActions(new Error('cancelled by test')), 1);
  await assert.rejects(operation, /cancelled by test/);
  assert.equal(instance.isDisposed, false);
  assert.equal(instance.signal.aborted, false);
  assert.equal(instance.status, 'mounted');
  assert.equal(instance.state.completed, false);
});

test('44 unsafe nested state keys and mutation after disposal are rejected', async (t) => {
  const { dom, registry } = await fixture(t);

  class GuardedStateComponent extends ReactiveComponent {
    static key = 'guarded-state';
    state() { return { profile: { name: 'RawNode' } }; }
    render() { return this.host.ownerDocument.createElement('div'); }
  }

  registry.register(GuardedStateComponent);
  const host = dom.createElement('div');
  dom.document.body.appendChild(host);
  const instance = await registry.mount('guarded-state', host);

  assert.throws(
    () => { instance.state.profile.__proto__ = { polluted: true }; },
    (error) => error?.code === 'REACTIVE_COMPONENT_STATE_KEY_UNSAFE',
  );
  assert.equal({}.polluted, undefined);

  await instance.dispose('test');
  assert.throws(
    () => { instance.state.profile.name = 'Changed'; },
    (error) => error?.code === 'REACTIVE_COMPONENT_STATE_DISPOSED',
  );
});

test('47 production boot can freeze the registry after the initial compile', async (t) => {
  const { dom, registry } = await fixture(t);
  registry.register(BaseCounter);
  await registry.boot({ root: dom.document, observe: false, freeze: true });
  assert.equal(registry.frozen, true);

  class LateComponent extends ReactiveComponent {
    static key = 'late-component';
    render() { return this.host.ownerDocument.createElement('div'); }
  }

  assert.throws(() => registry.register(LateComponent), /frozen/);
});

test('48 embedded component output is disposed on rerender and parent disposal', async (t) => {
  const { dom, registry } = await fixture(t);
  let mounts = 0;
  let disposals = 0;

  class EmbeddedOwner extends ReactiveComponent {
    static key = 'embedded-owner';
    static actions = ['refresh'];

    state() {
      return { revision: 0 };
    }

    refresh() {
      this.state.revision += 1;
      return this.requestUpdate();
    }

    render() {
      return {
        mount: async (host) => {
          mounts += 1;
          host.appendChild(host.ownerDocument.createTextNode(`embedded:${this.state.revision}`));
          return {
            async unmount() {
              disposals += 1;
            },
          };
        },
      };
    }
  }

  registry.register(EmbeddedOwner);
  const host = dom.createElement('div');
  dom.document.body.appendChild(host);
  const instance = await registry.mount('embedded-owner', host);
  await dom.flush();
  assert.equal(mounts, 1);

  await instance.dispatch('refresh');
  await dom.flush();
  assert.equal(mounts, 2);
  assert.equal(disposals, 1);

  await instance.dispose();
  await dom.flush();
  assert.equal(disposals, 2);
});

test('49 renderer fallback preserves the registered host element', async (t) => {
  const { ReactiveComponentRenderer } = await import('../../resources/assets/js/reactive/component/client/ReactiveComponentRenderer.js');
  const dom = createReactiveComponentDomHarness();
  const renderer = new ReactiveComponentRenderer({
    morph: {
      async morph() {
        throw new Error('forced morph failure');
      },
    },
  });
  const registry = new ReactiveComponentRegistry({ development: true, renderer });
  t.after(async () => {
    await registry.close({ reason: 'test' });
    dom.restore();
  });

  class FallbackComponent extends ReactiveComponent {
    static key = 'fallback-component';
    state() { return { value: 1 }; }
    render() {
      const node = this.host.ownerDocument.createElement('output');
      node.setAttribute('data-value', String(this.state.value));
      return node;
    }
  }

  registry.register(FallbackComponent);
  const host = dom.createElement('div');
  dom.document.body.appendChild(host);
  const instance = await registry.mount('fallback-component', host);
  instance.state.value = 2;
  const result = await instance.requestUpdate();
  assert.equal(instance.host, host);
  assert.equal(registry.instance(host), instance);
  assert.equal(result, instance);
  assert.equal(host.firstChild?.getAttribute?.('data-value'), '2');
});
