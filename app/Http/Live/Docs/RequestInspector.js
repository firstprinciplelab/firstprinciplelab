'use strict';

import { LiveComponent, action, prop } from '#live';

export default class RequestInspector extends LiveComponent {
  static key = 'docs-request-inspector';
  static view = 'live.docs.request-inspector';
  static explicitActions = true;
  static props = {
    path: prop('string').default('/docs/1.x/live').maxBytes(1024),
    method: prop('string').default('GET').validate((value) => ['GET', 'HEAD'].includes(value)),
  };
  static actions = { inspect: action() };

  async mount() {
    await super.mount({ inspections: 0, inspectedAt: null, responseSummary: 'Ready.' });
  }

  inspect() {
    this.state.inspections++;
    this.state.inspectedAt = new Date().toISOString();
    this.state.responseSummary = `${this.props.method} ${this.props.path} → HTTP delivers the page; Live handles component actions.`;
  }
}
