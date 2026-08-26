'use strict';

export class DeliveryDeadline {
  constructor(timeoutMs, parentSignal = null) {
    this.controller = new AbortController(); this.timer = null;
    if (parentSignal?.aborted) this.controller.abort(parentSignal.reason);
    else parentSignal?.addEventListener?.('abort', () => this.controller.abort(parentSignal.reason), { once: true });
    if (Number(timeoutMs) > 0) { this.timer = setTimeout(() => this.controller.abort(new Error('Phone delivery deadline exceeded')), Number(timeoutMs)); this.timer.unref?.(); }
  }
  get signal() { return this.controller.signal; }
  close() { clearTimeout(this.timer); }
}
export default DeliveryDeadline;
