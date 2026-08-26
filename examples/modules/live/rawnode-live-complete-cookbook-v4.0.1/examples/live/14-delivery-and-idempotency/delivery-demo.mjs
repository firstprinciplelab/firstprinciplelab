"use strict";
import { LiveOperationLedger, LiveActionScheduler, LIVE_DELIVERY_STATE } from "#live";
const ledger = new LiveOperationLedger({ maxEntries: 100, ttlMs: 60_000, maxResultBytes: 64 * 1024 });
const scheduler = new LiveActionScheduler({
    maxConcurrent: 4,
    maxQueued: 20,
    maxQueuedPerKey: 10,
    defaultTimeoutMs: 1000,
});
const operation = {
    operationId: "op-1",
    componentId: "counter-1",
    componentName: "counter",
    action: "increment",
    input: { params: [1] },
};
ledger.admit(operation);
ledger.transition("op-1", LIVE_DELIVERY_STATE.QUEUED);
const result = await scheduler.schedule("counter:counter-1", async () => ({ count: 1 }));
ledger.commit("op-1", result);
const duplicate = ledger.admit(operation);
process.stdout.write(`${JSON.stringify({ result, duplicate: duplicate.duplicate, record: ledger.get("op-1") }, null, 2)}
`);
await scheduler.close();
ledger.close();
