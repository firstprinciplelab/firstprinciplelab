'use strict';

import { LiveComponent, action, prop } from '#live';

export default class NestedRnvSimpleChild extends LiveComponent {
  static key = 'nested-rnv-simple-child';
  static view = 'live.examples.nested-rnv.simple-child';
  static explicitActions = true;

  static actions = {
    incrementLocal: action(),
    resetLocal: action(),
  };

  static props = {
    message: prop('string')
      .required()
      .maxBytes(512),

    accent: prop('string')
      .default('indigo')
      .validate((value) => {
        return ['indigo', 'emerald', 'amber'].includes(value);
      }),
  };

  async mount() {
    await super.mount({
      localClicks: 0,
      propUpdates: 0,
      lastChangedProps: [],
    });
  }

  async propsUpdated(changes = []) {
    this.state.propUpdates++;
    this.state.lastChangedProps = changes
      .map((change) => String(change?.name || ''))
      .filter(Boolean)
      .slice(0, 16);
  }

  incrementLocal() {
    this.state.localClicks = (
      Math.max(0, Number(this.state.localClicks) || 0) + 1
    );
  }

  resetLocal() {
    this.state.localClicks = 0;
  }
}
