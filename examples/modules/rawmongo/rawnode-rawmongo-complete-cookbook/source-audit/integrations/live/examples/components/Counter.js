// src/rawnode-live/examples/components/Counter.js
'use strict';

import { LiveComponent } from '../../src/component/LiveComponent.js';

export default class Counter extends LiveComponent {
  static listeners = {
    'notification': 'onNotification'
  };

  async mount(props = {}) {
    await super.mount({ count: 0, ...props });
  }

  increment() {
    this.state.count++;
  }
    decrement() {
    this.state.count--;
  }


  onNotification(payload) {
    // example: silent broadcast-triggered action
    // payload is whatever server broadcast sent
    this.state.lastNotification = payload?.message || '...';
  }

  async renderInner() {
    // Laravel-ish developer joy: render a view directly
    return this.view.render('live.counter', { ...this.state });
  }
}
