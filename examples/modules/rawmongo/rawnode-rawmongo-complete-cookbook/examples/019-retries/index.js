'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { RetryBudget, DeliveryState } from '#rawmongo';

export async function main() {
    const initial = new RetryBudget({ retries: 2 });
assert.equal(initial.attemptsRemaining, 2);
const firstRetry = initial.next({ reason: 'network-before-write', delivery: DeliveryState.NOT_ADMITTED });
const secondRetry = firstRetry.next({ reason: 'not-primary', delivery: DeliveryState.SERVER_REJECTED });
assert.equal(secondRetry.exhausted, false);
assert.equal(secondRetry.retries, 2);
const exhausted = secondRetry.next({ reason: 'third-attempt', delivery: DeliveryState.SERVER_REJECTED });
assert.throws(() => exhausted.assertAvailable('example'), (error) => error.code === 'RAWMONGO_RETRY_BUDGET_EXHAUSTED');
assert.equal(DeliveryState.OUTCOME_UNKNOWN, 'outcomeUnknown');
print('retries', exhausted.snapshot());
  }

  if (isMain(import.meta.url)) await main();
