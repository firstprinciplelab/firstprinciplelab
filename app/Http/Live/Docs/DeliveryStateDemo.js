'use strict';

import { LiveComponent, action } from '#live';

const STATES = Object.freeze(['notAdmitted', 'queued', 'written', 'possiblyExecuted', 'acknowledged', 'outcomeUnknown']);

export default class DeliveryStateDemo extends LiveComponent {
  static key = 'docs-delivery-state-demo';
  static view = 'live.docs.delivery-state-demo';
  static explicitActions = true;
  static actions = { advance: action(), reset: action() };

  async mount() { await super.mount({ index: 0, state: STATES[0], transitions: 0 }); }
  advance() {
    this.state.index = (this.state.index + 1) % STATES.length;
    this.state.state = STATES[this.state.index];
    this.state.transitions++;
  }
  reset() { this.state.index = 0; this.state.state = STATES[0]; this.state.transitions = 0; }
}
