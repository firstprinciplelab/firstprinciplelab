"use strict";
import { DataModelDefinition } from "#rawmongo/studio/index.js";
import DataStudioOrder from "#models/DataStudioOrder.js";
export default class DataStudioOrderDataDefinition extends DataModelDefinition {
    static id = "data-studio-order";
    static model = DataStudioOrder;
    static collection = "data_studio_orders";
    static fields = Object.freeze({
        tenant_id: Object.freeze({ type: "objectId", required: true, sensitive: true }),
        user_id: Object.freeze({ type: "objectId", required: true }),
        status: Object.freeze({
            type: "string",
            required: true,
            enum: ["draft", "paid", "cancelled"],
            default: "draft",
        }),
        total_minor: Object.freeze({ type: "integer", required: true, min: 0 }),
        currency: Object.freeze({ type: "string", required: true, maxBytes: 3 }),
    });
    static indexes = Object.freeze([
        Object.freeze({
            key: Object.freeze({ tenant_id: 1, user_id: 1, created_at: -1 }),
            options: Object.freeze({ name: "data_studio_orders_user_timeline" }),
        }),
        Object.freeze({
            key: Object.freeze({ tenant_id: 1, status: 1, updated_at: -1 }),
            options: Object.freeze({ name: "data_studio_orders_status_timeline" }),
        }),
    ]);
    static relations = Object.freeze({
        user: Object.freeze({
            type: "belongsTo",
            model: "data-studio-user",
            localField: "user_id",
            foreignField: "_id",
        }),
    });
    static tenancy = Object.freeze({ enabled: true, required: true, field: "tenant_id" });
    static cache = Object.freeze({ enabled: false });
    static events = Object.freeze({ created: "data-studio-order:created", paid: "data-studio-order:paid" });
}
