'use strict';

import { LiveComponent } from "#live";

export default class Product extends LiveComponent {
  static key = "product";
  static view = "live.product";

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
    this.state.counter = 100;
    this.state.products = [
    { name: 'Jollof Rice', price: 5000, stock: 12 },
    { name: 'Palm Butter', price: 3500, stock: 8 },
    { name: 'Cassava Leaf', price: 4500, stock: 20 },
  ];
    return this;
  }

  // TODO: add actions (methods) that you call from rn:click / listeners
}
