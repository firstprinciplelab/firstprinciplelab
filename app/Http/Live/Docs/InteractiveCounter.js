'use strict';

import { LiveComponent, action, prop } from '#live';

export default class InteractiveCounter extends LiveComponent {
  static key = 'docs-interactive-counter';
  static view = 'live.docs.interactive-counter';
  static explicitActions = true;
  static props = {
    title: prop('string').default('Interactive Counter').maxBytes(128),
    initial: prop('integer').default(0).coerce(),
    step: prop('integer').default(1).coerce().validate((value) => value >= 1 && value <= 100),
  };
  static actions = { increment: action(), decrement: action(), reset: action() };

  async mount() {
    await super.mount({ count: this.props.initial, actions: 0 });
  }

  increment() { this.state.count += this.props.step; this.state.actions++; }
  decrement() { this.state.count -= this.props.step; this.state.actions++; }
  reset() { this.state.count = this.props.initial; this.state.actions++; }
}
