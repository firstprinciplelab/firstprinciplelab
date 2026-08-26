"use strict";
import { DataModelDefinition } from "#rawmongo/studio/index.js";
import DataStudioUser from "#models/DataStudioUser.js";
import DataStudioUserFactory from "#app/Factories/DataStudioUserFactory.js";
import DataStudioUserSeed from "#app/Seeds/DataStudioUserSeed.js";
export default class DataStudioUserDataDefinition extends DataModelDefinition {
    static id = "data-studio-user";
    static model = DataStudioUser;
    static collection = "data_studio_users";
    static fields = Object.freeze({
        tenant_id: Object.freeze({ type: "objectId", required: true, sensitive: true }),
        email: Object.freeze({ type: "email", required: true, maxBytes: 320 }),
        name: Object.freeze({ type: "string", required: true, maxBytes: 255 }),
        status: Object.freeze({
            type: "string",
            required: true,
            enum: ["active", "suspended", "pending"],
            default: "pending",
        }),
    });
    static indexes = Object.freeze([
        Object.freeze({
            key: Object.freeze({ tenant_id: 1, email: 1, deleted_at: 1 }),
            options: Object.freeze({ unique: true, name: "data_studio_users_unique_email" }),
        }),
        Object.freeze({
            key: Object.freeze({ tenant_id: 1, status: 1, updated_at: -1 }),
            options: Object.freeze({ name: "data_studio_users_status_timeline" }),
        }),
    ]);
    static relations = Object.freeze({
        orders: Object.freeze({
            type: "hasMany",
            model: "data-studio-order",
            localField: "_id",
            foreignField: "user_id",
        }),
    });
    static tenancy = Object.freeze({ enabled: true, required: true, field: "tenant_id" });
    static cache = Object.freeze({
        enabled: true,
        ttlSeconds: 300,
        staleSeconds: 30,
        negativeTtlSeconds: 15,
        tags: ["data-studio-users", "tenant:{tenant_id}"],
        invalidateOn: ["created", "updated", "deleted", "restored"],
    });
    static events = Object.freeze({ created: "data-studio-user:created", updated: "data-studio-user:updated" });
    static security = Object.freeze({ sensitive: ["tenant_id", "email"], exportable: true, redactExports: true });
    static factory = DataStudioUserFactory;
    static seeder = DataStudioUserSeed;
}
