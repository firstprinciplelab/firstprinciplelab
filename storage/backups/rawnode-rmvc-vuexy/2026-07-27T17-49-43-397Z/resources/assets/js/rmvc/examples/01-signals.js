'use strict';

import { signal, computed, effect, batch } from '#reactivity';

export function mountBasicCounter(root) {
  const count = signal(0, { name: 'examples.counter' });
  const doubled = computed(() => count() * 2);

  const decrement = root.querySelector('[data-decrement]');
  const increment = root.querySelector('[data-increment]');
  const output = root.querySelector('[data-count]');
  const doubledOutput = root.querySelector('[data-doubled]');

  const render = effect(() => {
    output.textContent = String(count());
    doubledOutput.textContent = String(doubled());
  });

  const onIncrement = () => count.set((value) => value + 1);
  const onDecrement = () => count.set((value) => value - 1);
  increment.addEventListener('click', onIncrement);
  decrement.addEventListener('click', onDecrement);

  batch(() => {
    count.set(2);
    count.set((value) => value + 3);
  });

  return () => {
    render?.();
    increment.removeEventListener('click', onIncrement);
    decrement.removeEventListener('click', onDecrement);
  };
}
