"use strict";

import { CommentService, MemoryCommentRepository } from "../../_support/enterprise-source.js";

const actor = { id: "reviewer-1" };
const repository = new MemoryCommentRepository();
const events = [];
const service = new CommentService({
    repository,
    authorize: async (action, currentActor) => Boolean(currentActor?.id) && action.startsWith("comment."),
    events: { emit: (event, payload) => events.push({ event, payload }) },
});
const thread = await service.createThread({
    documentId: "doc-1",
    body: "Clarify this sentence.",
    anchor: { blockId: "p", from: 0, to: 8 },
    actor,
    metadata: { tenantId: "tenant-a", workspaceId: "docs" },
});
await service.reply(thread.id, { body: "Updated in the next revision.", actor });
await service.resolve(thread.id, { actor, resolved: true });
await service.resolve(thread.id, { actor, resolved: false });
const threads = await service.list("doc-1");
process.stdout.write(`${JSON.stringify({ threads, events: events.map((row) => row.event) }, null, 2)}\n`);
