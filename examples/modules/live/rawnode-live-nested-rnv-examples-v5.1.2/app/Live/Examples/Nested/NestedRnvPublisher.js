'use strict';

import { LiveComponent, action, prop } from '#live';

export default class NestedRnvPublisher extends LiveComponent {
  static key = 'nested-rnv-publisher';
  static view = 'live.examples.nested-rnv.publisher';
  static explicitActions = true;

  static actions = {
    publish: action(),
  };

  static props = {
    room: prop('string')
      .required()
      .maxBytes(256)
      .immutable(),

    eventName: prop('string')
      .default('nested-rnv:announcement')
      .maxBytes(128)
      .immutable(),
  };

  static syncAllow = ['message'];
  static syncMaxFields = 4;
  static syncMaxDepth = 2;
  static syncMaxValueBytes = 2 * 1024;

  async mount() {
    await super.mount({
      message: '',
      published: 0,
    });
  }

  publish() {
    const message = String(this.state.message || '')
      .trim()
      .slice(0, 500);

    if (!message) {
      this.error(
        'message',
        'Enter a message before publishing.',
      );

      return false;
    }

    this.clearErrors();
    this.state.published++;
    this.state.message = '';

    // Ask the page module to send the canonical room signal. Signal admission
    // and room authorization still happen on the RawNode Live server.
    this.emit('browser:commands', {
      commands: [
        {
          name: 'event.dispatch',
          target: ':root',

          payload: {
            name: 'nested-rnv:signal-request',
            bubbles: true,

            detail: {
              room: this.props.room,
              event: this.props.eventName,

              data: {
                message,
                publisherId: this.cid,
                sequence: this.state.published,
                at: Date.now(),
              },
            },
          },
        },
      ],
    });

    return true;
  }
}
