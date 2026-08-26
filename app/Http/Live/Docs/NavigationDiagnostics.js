'use strict';

import { LiveComponent, action } from '#live';

export default class NavigationDiagnostics extends LiveComponent {
  static key = 'docs-navigation-diagnostics';
  static view = 'live.docs.navigation-diagnostics';
  static explicitActions = true;
  static actions = { snapshot: action(), clear: action() };

  async mount() { await super.mount({ snapshots: 0, message: 'Use browser diagnostics to inspect the current SDSPA transaction.' }); }
  snapshot() { this.state.snapshots++; this.state.message = `Navigation snapshot requested at ${new Date().toISOString()}.`; this.emit('docs:navigation-snapshot', { sequence: this.state.snapshots }); }
  clear() { this.state.message = 'Diagnostics cleared.'; }
}
