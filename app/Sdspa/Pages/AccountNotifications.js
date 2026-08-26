"use strict";

import { SdspaPageDefinition } from "#sdspa/studio/index.js";

export default class AccountNotifications extends SdspaPageDefinition {
    static id = "account-notifications";
    static version = "1.0.0";
    static path = "/account-notifications";
    static methods = ["GET"];
    static view = "sdspa.pages.account-notifications";
    static format = "markdown";
    static layout = "layouts.sdspa.app";
    static target = "#app";
    static layoutTarget = "#rn-layout";
    static middleware = ["web"];
    static assets = [];
    static modules = ["account-notifications"];
    static regions = [];
    static morph = true;
    static preserveScroll = true;
    static titleStrategy = "server";
    static cache = { enabled: true, private: false, ttlMs: 30000 };
    static prefetch = { enabled: true, mode: "intent" };
    static security = { sameOrigin: true, allowInlineScripts: false, allowedModulePrefixes: ["#", "/assets/js/"] };
    static variables = {
        title: { type: "string", required: false, maxBytes: 256, default: "AccountNotifications" },
        content: { type: "string", required: false, maxBytes: 1048576, default: "" },
    };

    static async data({ app, request, params, signal }) {
        signal?.throwIfAborted?.();
        return { title: "AccountNotifications", content: "", params, requestId: request?.id || null };
    }

    static title({ data }) {
        return data?.title || "AccountNotifications";
    }
}
