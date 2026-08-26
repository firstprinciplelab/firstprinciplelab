"use strict";

import {
    EditorEngine,
    EditorUnitOfWork,
    RawMongoEditorHistoryRepository,
    RawMongoEditorOutboxRepository,
    RawMongoEditorRepository,
    configureRawMongoRuntime,
    createDefaultEditorSchema,
    createEditorConfig,
} from "rawnode/editor";
import { Mongo } from "#rawmongo";

export async function createPersistentEditor(app) {
    const rawMongo = app.resolve?.("rawmongo") || Mongo;
    configureRawMongoRuntime(rawMongo, { source: "application", replace: true });
    const config = createEditorConfig({ profile: "production" });
    const schema = createDefaultEditorSchema({
        compile: true,
        version: config.schema.version,
        security: config.security,
        limits: config.security.limits,
    });
    const repository = new RawMongoEditorRepository({
        collection: config.collection,
        database: config.database,
        recentOperationIds: config.persistence.recentOperationIds,
    });
    const history = new RawMongoEditorHistoryRepository({
        operationsCollection: config.operationsCollection,
        revisionsCollection: config.revisionsCollection,
        database: config.database,
    });
    const outbox = new RawMongoEditorOutboxRepository({
        collection: config.outboxCollection,
        database: config.database,
    });
    const unitOfWork = new EditorUnitOfWork({ repository, history, outbox, schema, config });
    const engine = new EditorEngine({ config, schema, repository, history, outbox, unitOfWork });
    return {
        engine,
        repository,
        history,
        outbox,
        async close() {
            await engine.close();
        },
    };
}
