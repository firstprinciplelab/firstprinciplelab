'use strict';

import { LiveComponent, action } from '#live';

export default class CounterVNext extends LiveComponent {
  static key = 'counter-v-next';
  static view = 'live.counter-v-next';
  static explicitActions = true;
  static actions = {
    increment: action(),
    decrement: action(),
    reset: action(),
  };

  static shouldPersist = true;
  static persistScope = 'room';
  static persistKey = 'rawnode:live:examples:counter-v-next';
  static persistFields = ['count'];

  static shouldBroadcast = true;
  static broadcastRoom = 'public.examples.counter';
  static broadcastFields = ['count'];

  async mount(props = {}) {
    await super.mount({
      count: Number.isFinite(Number(props.count)) ? Number(props.count) : 0,
      step: Number.isFinite(Number(props.step)) ? Number(props.step) : 1,
    });
  }

  increment(step = this.state.step) {
    this.state.count += normalizeStep(step);
    this.emit('counter:changed', { count: this.state.count });
  }

  decrement(step = this.state.step) {
    this.state.count -= normalizeStep(step);
    this.emit('counter:changed', { count: this.state.count });
  }

  reset() {
    this.state.count = 0;
    this.emit('counter:changed', { count: 0 });
  }
}

function normalizeStep(value) {
  const step = Number(value);
  return Number.isFinite(step) && Math.abs(step) <= 1_000 ? step : 1;
}
