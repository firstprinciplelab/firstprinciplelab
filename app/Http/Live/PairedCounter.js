'use strict';

import { LiveComponent } from '#live';

export default class PairedCounter extends LiveComponent {
  static key = 'paired-counter';
  static view = 'live.paired-counter';
  static actions = ['increment', 'decrement', 'reset'];

  static shouldPersist = false;
  static persistScope = 'room';
  static persistKey = 'rawnode:live:paired-counter:global';
  static persistFields = ['count'];

  static shouldBroadcast = true;
  static broadcastRoom = 'general';
  static broadcastFields = ['count'];

  async mount(props = {}) {
    await super.mount({ count: 5, ...props });
    const count = Number(this.state.count);
    this.state.count = Number.isFinite(count) ? count : 0;
    return this;
  }

  increment() { this.state.count += 1; }
  decrement() { this.state.count -= 1; }
  reset() { this.state.count = 0; }
}
