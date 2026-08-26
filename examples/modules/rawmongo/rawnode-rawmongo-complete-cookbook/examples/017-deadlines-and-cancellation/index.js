'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { Deadline, abortableSleep } from '#rawmongo/core';

export async function main() {
    const deadline = Deadline.from({ timeoutMS: 50 });
assert.equal(deadline.enabled, true);
const controller = new AbortController();
const sleeping = abortableSleep(1000, { signal: controller.signal, phase: 'exampleBackoff' });
controller.abort(new Error('cancelled-by-example'));
await assert.rejects(
  sleeping,
  (error) => error.code === 'RAWMONGO_ABORTED' || /aborted/i.test(error.message),
);
await new Promise((resolve) => setTimeout(resolve, 60));
assert.throws(() => deadline.throwIfExpired('example'), /deadline|expired|timeout/i);
print('deadlines-and-cancellation', deadline.toJSON());
  }

  if (isMain(import.meta.url)) await main();
