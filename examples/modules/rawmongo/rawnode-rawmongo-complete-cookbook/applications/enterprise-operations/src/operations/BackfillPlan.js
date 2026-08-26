import { DurableBackfillJob } from '#rawmongo/enterprise';

export function createBackfillPlan(records, options = {}) {
  const values = records;
  return new DurableBackfillJob({
    id: options.id || 'operations-normalize-state',
    batchSize: options.batchSize || 2,
    minimumBatchSize: 1,
    maximumBatchSize: 10,
    targetBatchMS: 50,
    requireCheckpointProgress: true,
    async fetch({ checkpoint, limit }) {
      const offset = Number(checkpoint?.offset || 0);
      const items = values.slice(offset, offset + limit);
      return { items, checkpoint: { offset: offset + items.length } };
    },
    async apply(items, { checkpoint }) {
      for (const item of items) item.state = String(item.state || 'unknown').toLowerCase();
      return { processed: items.length, checkpoint: { offset: Number(checkpoint?.offset || 0) + items.length } };
    },
    async verify() { return { ok: values.every((item) => item.state === item.state.toLowerCase()) }; },
  });
}

export default createBackfillPlan;
