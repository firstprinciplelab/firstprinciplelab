import { OutboxDispatcher } from '#rawmongo/orm';

export function createOutboxWorker(collection, handlers, options = {}) {
  return new OutboxDispatcher(collection, handlers, {
    owner: options.owner || `commerce:${process.pid}`,
    leaseMS: options.leaseMS || 30_000,
    renewEveryMS: options.renewEveryMS || 10_000,
    maxAttempts: options.maxAttempts || 10,
    maxConcurrency: options.maxConcurrency || 8,
  });
}

export default createOutboxWorker;
