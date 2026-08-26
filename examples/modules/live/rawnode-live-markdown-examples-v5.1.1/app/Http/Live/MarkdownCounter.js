'use strict';

import { LiveComponent, action } from '#live';

export default class MarkdownCounter extends LiveComponent {
  static key = 'markdown-counter';
  static view = {
    name: 'live.markdown-counter',
    format: 'markdown',
    trust: 'application',
    options: {
      toc: false,
      components: true,
    },
  };
  static explicitActions = true;
  static actions = {
    increment: action(),
    decrement: action(),
    reset: action(),
    setStep: action().validate(([step]) => Number.isFinite(Number(step))),
  };
  static syncAllow = ['step'];

  async mount(props = {}) {
    await super.mount({
      count: Number.isFinite(Number(props.count)) ? Number(props.count) : 0,
      step: Number.isFinite(Number(props.step)) ? Number(props.step) : 1,
    });
  }

  increment() { this.state.count += this.state.step; }
  decrement() { this.state.count -= this.state.step; }
  reset() { this.state.count = 0; }
  setStep(step) {
    const value = Math.max(1, Math.min(100, Math.trunc(Number(step))));
    if (!Number.isFinite(value)) {
      this.error('step', 'Step must be a number.');
      return false;
    }
    this.clearErrors();
    this.state.step = value;
    return true;
  }
}
