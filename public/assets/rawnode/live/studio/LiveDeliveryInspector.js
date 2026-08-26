'use strict';
export class LiveDeliveryInspector {
  constructor({ engine = null } = {}) { this.engine = engine; }
  snapshot() {
    return {
      pending: this.engine?.operations?.pending?.() || [],
      offline: this.engine?.offline?.snapshot?.() || null,
      transport: this.engine?.transport?.status?.() || this.engine?.client?.status?.() || null,
      batches: this.engine?.batch?.snapshot?.() || null,
    };
  }
}
export default LiveDeliveryInspector;
