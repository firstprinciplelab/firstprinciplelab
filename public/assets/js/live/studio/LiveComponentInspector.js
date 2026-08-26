'use strict';

export class LiveComponentInspector {
  constructor({ root = document, engine = null } = {}) { this.root = root; this.engine = engine; }
  list() {
    return [...this.root.querySelectorAll('[data-live-component], [rn-live], [data-rn-live]')].map((element) => ({
      id: element.getAttribute('data-live-id') || element.id || null,
      component: element.getAttribute('data-live-component') || element.getAttribute('rn-live') || element.getAttribute('data-rn-live') || null,
      key: element.getAttribute('data-live-key') || null,
      connected: element.isConnected,
      children: element.querySelectorAll('[data-live-component], [rn-live], [data-rn-live]').length,
    }));
  }
  get(identity) { return this.list().find((entry) => entry.id === identity || entry.key === identity || entry.component === identity) || null; }
}
export default LiveComponentInspector;
