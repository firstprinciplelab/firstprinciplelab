'use strict';

import { LiveComponent, action, prop } from '#live';

export default class NestedRnvStatsPanel extends LiveComponent {
  static key = 'nested-rnv-stats-panel';
  static view = 'live.examples.nested-rnv.stats-panel';
  static explicitActions = true;

  static actions = {
    recordChildEvent: action().validate(([payload]) => {
      return (
        payload !== null
        && typeof payload === 'object'
        && !Array.isArray(payload)
      );
    }),
  };

  static props = {
    projectId: prop('string')
      .required()
      .maxBytes(128)
      .immutable(),

    heading: prop('string')
      .default('Project metrics')
      .maxBytes(256),

    metrics: prop('array')
      .required()
      .maxDepth(8)
      .maxBytes(64 * 1024),

    scale: prop('integer')
      .default(1)
      .coerce(),

    sharedPulse: prop('integer')
      .default(0)
      .coerce(),

    lastDescendantEvent: prop('object')
      .default({})
      .maxDepth(4)
      .maxBytes(4 * 1024),
  };

  async mount() {
    await super.mount({
      propUpdates: 0,
      childEvents: 0,
      lastChildEvent: null,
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

  recordChildEvent(payload = {}) {
    const event = safeChildEvent(payload);

    this.state.childEvents++;
    this.state.lastChildEvent = event;

    // The first browser-mediated call targeted this immediate parent. After
    // this response is committed, emit a second bounded event that targets the
    // root ancestor. This keeps ancestor operations ordered by response.
    this.emit('browser:commands', {
      commands: [
        {
          name: 'event.dispatch',
          target: ':root',

          payload: {
            name: 'nested-rnv:parent-event',
            bubbles: true,

            detail: {
              ...event,
              statsPanelId: this.cid,
              rootId: this.rootId,
            },
          },
        },
      ],
    });
  }
}

function safeChildEvent(payload) {
  return {
    metricId: String(payload.metricId || '').slice(0, 128),
    label: String(payload.label || '').slice(0, 256),
    localClicks: Math.max(0, Number(payload.localClicks) || 0),
    childId: String(payload.childId || '').slice(0, 256),
    parentId: String(payload.parentId || '').slice(0, 256),
    rootId: String(payload.rootId || '').slice(0, 256),
    at: Number.isFinite(Number(payload.at))
      ? Number(payload.at)
      : Date.now(),
  };
}
