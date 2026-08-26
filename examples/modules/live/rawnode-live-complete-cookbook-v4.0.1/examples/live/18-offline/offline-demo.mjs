"use strict";
import { LiveOfflineCoordinator, LIVE_OFFLINE_POLICY } from "#rawnode-live/browser";
import FakeStorage from "#cookbook-tests/FakeStorage.js";
const storage = new FakeStorage();
const c = new LiveOfflineCoordinator({ storage, maxEntries: 5, maxBytes: 8192, ttlMs: 60_000 });
c.online = false;
c.admit(
    { operationId: "todo-1", componentId: "todos", action: "add", params: ["Read"], idempotent: true },
    { policy: LIVE_OFFLINE_POLICY.QUEUE }
);
c.online = true;
const result = await c.reconcile({
    status: async () => ({ state: "notAdmitted" }),
    replay: async (record) => ({ operationId: record.operationId, delivery: "written" }),
});
process.stdout.write(`${JSON.stringify({ result, snapshot: c.snapshot() }, null, 2)}
`);
c.close();
