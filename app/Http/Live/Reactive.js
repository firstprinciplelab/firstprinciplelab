'use strict';

// app/Http/Live/Reactive.js
import { LiveComponent } from "#live";

export default class Reactive extends LiveComponent {
  static key = "reactive";
  static view = "live.reactive";

  // --- Persistence (optional) ---
  static shouldPersist = false;
  static persistScope = "global";
  static persistKey = null;
  static persistFields = null;

  // --- Broadcast (optional) ---
  static shouldBroadcast = false;
  static broadcastRoom = null;
  static broadcastFields = null;

  async mount(props = {}) {
    await super.mount(props);
    return this;
  }

  // TODO: add actions (methods) that you call from rn:click / listeners
}
