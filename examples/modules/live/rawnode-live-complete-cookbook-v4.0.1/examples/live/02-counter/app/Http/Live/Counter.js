'use strict';
import { LiveComponent, action } from '#live';

export default class Counter extends LiveComponent {
  static key = 'counter';
  static view = 'live.counter';
  static explicitActions = true;
  static actions = {
    increment: action(),
    decrement: action(),
    reset: action(),
  };

  async mount(props = {}) {
    await super.mount({
      count: finite(props.count, 0),
      step: finite(props.step, 1),
    });
  }

  increment(step = this.state.step) { this.state.count += finite(step, 1); }
  decrement(step = this.state.step) { this.state.count -= finite(step, 1); }
  reset() { this.state.count = 0; }
}
function finite(value, fallback) { const number = Number(value); return Number.isFinite(number) ? number : fallback; }
