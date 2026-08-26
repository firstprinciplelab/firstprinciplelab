'use strict';
import { redact, resolveService } from '../support/index.js';

export class LiveStudioEventBridge {
  constructor({ app = null, prefix = 'live:studio:' } = {}) { this.app = app; this.prefix = prefix; }
  async emit(name, payload = {}, context = {}) {
    const events = resolveService(this.app, ['events', 'event.bus', 'events.dispatcher'], null);
    const envelope = { name: `${this.prefix}${name}`, payload: redact(payload), context: redact(context), timestamp: Date.now() };
    if (typeof events?.dispatch === 'function') await events.dispatch(envelope.name, envelope);
    else if (typeof events?.emit === 'function') events.emit(envelope.name, envelope);
    return envelope;
  }
}
export default LiveStudioEventBridge;
