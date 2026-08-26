'use strict';

export class LiveComponent {
  static shouldBroadcast = false;
  static broadcastRoom = null;

  constructor(ctx = {}) {
    this.app = ctx.app || null;
    this.view = ctx.view || null;
    this.live = ctx.live || { defaultRoom: 'general' };
    this.connection = ctx.connection || null;
    this.room = ctx.room || null;
    this.logger = ctx.logger || console;
    this.state = {};
    this.props = {};
  }

  async mount(props = {}) {
    this.props = structuredClone(props);
    this.state = { ...props };
    return this;
  }

  getBroadcastRoom(defaultRoom = null) {
    const C = this.constructor;
    if (!C.shouldBroadcast && !C.broadcastRoom) return null;
    return C.broadcastRoom || this.room || defaultRoom || null;
  }
}
