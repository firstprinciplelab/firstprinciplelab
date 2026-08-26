'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { DeliveryState, writeWasAttempted, withDelivery } from '#rawmongo/core';

export async function main() {
    const states = Object.values(DeliveryState);
assert.deepEqual(states, ['notAdmitted', 'queued', 'written', 'possiblyExecuted', 'serverRejected', 'acknowledged', 'outcomeUnknown']);
assert.equal(writeWasAttempted(DeliveryState.NOT_ADMITTED), false);
assert.equal(writeWasAttempted(DeliveryState.WRITTEN), true);
const error = withDelivery(new Error('network lost'), DeliveryState.OUTCOME_UNKNOWN, { requestId: 7 });
assert.equal(error.details.delivery, 'outcomeUnknown');
print('delivery-states', { states, attempted: states.filter(writeWasAttempted) });
  }

  if (isMain(import.meta.url)) await main();
