'use strict';
export class FrontendLifecycleInspector extends EventTarget {
  constructor() { super(); this.records = []; this.limit = 1000; }
  record(type, details = {}) { const item = Object.freeze({ type, at: Date.now(), details: Object.freeze({ ...details }) }); this.records.push(item); if (this.records.length > this.limit) this.records.splice(0, this.records.length - this.limit); this.dispatchEvent(new CustomEvent('record', { detail: item })); return item; }
  snapshot() { return Object.freeze([...this.records]); }
  clear() { this.records.length = 0; }
}
export default FrontendLifecycleInspector;
