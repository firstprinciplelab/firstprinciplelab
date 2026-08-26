'use strict';

import TransportAdapter from './TransportAdapter.js';
import { DeliveryState, operationResult } from '../delivery/DeliveryState.js';
import { estimateBytes } from '../support/safe.js';

/** In-process transport. No serialization or socket byte accounting occurs. */
export class LocalTransportAdapter extends TransportAdapter {
  constructor(dispatcher, options = {}) {
    super('local', options);
    this.dispatcher = dispatcher;
    this.trackLogicalBytes = options.trackLogicalBytes === true;
  }

  supports(instance) {
    return !!instance?.endpoint?.('local') || instance?.metadata?.local === true;
  }

  async call(instance, envelope, options = {}) {
    const started = performance.now();
    this.stats.calls++;
    if (this.trackLogicalBytes) this.stats.bytesOut += estimateBytes(envelope);

    try {
      const value = await this.dispatcher.dispatch(envelope, {
        ...options,
        transport: 'local',
        instance,
        trustedEnvelope: true,
      });
      this.stats.successes++;
      if (this.trackLogicalBytes) this.stats.bytesIn += estimateBytes(value);
      return operationResult({
        ok: true,
        delivery: DeliveryState.ACKNOWLEDGED,
        value,
        endpoint: instance.instanceId,
        transport: 'local',
        durationMs: performance.now() - started,
      });
    } catch (error) {
      this.stats.failures++;
      error.delivery ||= DeliveryState.SERVER_REJECTED;
      throw error;
    }
  }

  health() {
    return { ...super.health(), logicalByteAccounting: this.trackLogicalBytes };
  }
}

export default LocalTransportAdapter;
