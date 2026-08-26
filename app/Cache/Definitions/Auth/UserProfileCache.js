"use strict";

import { CacheDefinition } from "#cache/studio/index.js";

export default class UserProfileCache extends CacheDefinition {
    static id = "user-profile";
    static store = "app";
    static scope = "tenant";
    static namespace = "user-profile:tenant:{tenantId}";
    static keyTemplate = "{userId}";
    static variables = Object.freeze({
        tenantId: Object.freeze({ type: "string", required: true, maxBytes: 128, sensitive: true }),
        userId: Object.freeze({ type: "string", required: true, maxBytes: 128 }),
    });
    static tags = Object.freeze(["users", "tenant:{tenantId}", "user:{userId}"]);
    static ttl = "5m";
    static swr = Object.freeze({ staleFor: "1m", staleIfError: true });
    static jitter = "5%";
    static consistency = "read-your-writes";
    static durability = "best-effort";
    static failurePolicy = "open";
    static l2 = true;
    static lock = Object.freeze({ ttl: "10s", wait: "300ms", staleIfLocked: true });
    static maxValueBytes = 64 * 1024;
    static cardinality = Object.freeze({ bounded: true, maximum: 5_000_000, variables: ["tenantId", "userId"] });
    static sensitive = Object.freeze(["tenantId", "email"]);
    static invalidateOn = Object.freeze(["user:updated", "user:deleted", "user:role-changed"]);
    static sourceOfTruth = "users.repository";

    static async load({ app, variables, signal }) {
        signal?.throwIfAborted?.();
        const users = app.resolve("users.repository");
        const user = await users.findById(variables.userId, { tenantId: variables.tenantId, signal });
        if (!user) return null;
        return Object.freeze({
            id: String(user.id || user._id),
            name: String(user.name || ""),
            email: String(user.email || ""),
            status: String(user.status || "active"),
            roles: Object.freeze(Array.isArray(user.roles) ? user.roles.map(String) : []),
            updatedAt: user.updated_at || user.updatedAt || null,
        });
    }
}
