'use strict';

import { LiveComponent, action, prop } from '#live';

export default class NestedRnvSubscriber extends LiveComponent {
  static key = 'nested-rnv-subscriber';
  static view = 'live.examples.nested-rnv.subscriber';
  static explicitActions = true;

  static actions = {
    receiveAnnouncement: action(),
    clear: action(),
  };

  static listeners = {
    'nested-rnv:announcement': 'receiveAnnouncement',
  };

  static props = {
    label: prop('string')
      .required()
      .maxBytes(128),
  };

  async mount() {
    await super.mount({
      received: 0,
      lastMessage: '',
      lastPublisherId: null,
      lastSequence: 0,
    });
  }

  receiveAnnouncement(envelope = {}) {
    // dispatch_signal broadcasts { room, event, data }. The browser passes the
    // complete envelope to the declared listener action.
    const payload = (
      envelope?.data
      && typeof envelope.data === 'object'
    )
      ? envelope.data
      : envelope;

    this.state.received++;
    this.state.lastMessage = String(
      payload?.message || '',
    ).slice(0, 500);

    this.state.lastPublisherId = (
      String(payload?.publisherId || '').slice(0, 256)
      || null
    );

    this.state.lastSequence = Math.max(
      0,
      Number(payload?.sequence) || 0,
    );
  }

  clear() {
    this.state.received = 0;
    this.state.lastMessage = '';
    this.state.lastPublisherId = null;
    this.state.lastSequence = 0;
  }
}
