"use strict";

// app/Http/Live/Counter.js

import { LiveComponent } from "#live";

export default class Counter extends LiveComponent {
  static view = "live.counter";

  static actions = ["increment", "decrement", "reset"];

  static shouldPersist = true;
  static persistScope = "room";
  static persistKey = "rawnode:live:counter:global";
  static persistFields = ["count"];

  static shouldBroadcast = true;
  static broadcastRoom = "general";
  static broadcastFields =['count'];

  async mount(props = {}) {
    await super.mount({ count: 5, ...props });

    const n = Number(this.state.count);
    this.state.count = Number.isFinite(n) ? n : 0;
  }

  increment() {
    this.state.count++;
  }

  decrement() {
    this.state.count--;
  }

  reset() {
    this.state.count = 0;
  }


}