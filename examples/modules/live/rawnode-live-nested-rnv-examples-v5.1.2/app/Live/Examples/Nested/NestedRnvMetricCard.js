'use strict';

import { LiveComponent, action, prop } from '#live';

export default class NestedRnvMetricCard extends LiveComponent {
  static key = 'nested-rnv-metric-card';
  static view = 'live.examples.nested-rnv.metric-card';
  static explicitActions = true;

  static actions = {
    incrementLocal: action(),
    resetLocal: action(),
  };

  static props = {
    metricId: prop('string')
      .required()
      .maxBytes(128)
      .immutable(),

    label: prop('string')
      .required()
      .maxBytes(256),

    value: prop('number')
      .required()
      .coerce(),

    unit: prop('string')
      .default('')
      .maxBytes(32),

    pulse: prop('integer')
      .default(0)
      .coerce(),

    lastDescendantEvent: prop('object')
      .default({})
      .maxDepth(4)
      .maxBytes(4 * 1024),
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

    this.notifyParent();
  }

  resetLocal() {
    this.state.localClicks = 0;
    this.notifyParent();
  }

  notifyParent() {
    // RawNode Live currently has no native server-side emitUp() contract.
    // The Browser Control Plane safely emits a bounded CustomEvent from this
    // child root. The page module then targets this.parentId.
    this.emit('browser:commands', {
      commands: [
        {
          name: 'event.dispatch',
          target: ':root',

          payload: {
            name: 'nested-rnv:child-event',
            bubbles: true,

            detail: {
              metricId: this.props.metricId,
              label: this.props.label,
              localClicks: this.state.localClicks,
              childId: this.cid,
              parentId: this.parentId,
              rootId: this.rootId,
              at: Date.now(),
            },
          },
        },
      ],
    });
  }
}
