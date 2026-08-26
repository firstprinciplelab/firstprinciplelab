'use strict';

import { Event } from '#events/Event.js';

export default class OrderPaid extends Event {
  static eventName = 'billing:order:paid';

  constructor(order) {
    super({
      orderId: order?.id ?? order?._id ?? null,
      amount: order?.amount ?? null,
      currency: order?.currency ?? null
    });

    this.order = order;
  }

  shouldBroadcast() {
    // You might broadcast billing events across workers/nodes
    return false;
  }

  broadcastAs() {
    return OrderPaid.eventName;
  }
}
