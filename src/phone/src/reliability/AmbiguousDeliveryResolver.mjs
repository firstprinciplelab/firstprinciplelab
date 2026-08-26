'use strict';

export class AmbiguousDeliveryResolver {
  constructor(options = {}) { this.policy = options.policy || 'stop'; this.lookup = options.lookup || null; }
  async resolve(error, context = {}) {
    if (!error?.ambiguous) return { action: 'retry' };
    if (typeof this.lookup === 'function') {
      const status = await this.lookup(context);
      if (status === 'not-accepted') return { action: 'retry', status };
      if (status === 'accepted' || status === 'delivered') return { action: 'accept', status };
    }
    if (this.policy === 'retry') return { action: 'retry' };
    return { action: 'stop' };
  }
}
export default AmbiguousDeliveryResolver;
