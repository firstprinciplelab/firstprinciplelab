"use strict";
import { SdspaPageDefinition } from "#sdspa/studio/index.js";
export default class OperationsDashboardPage extends SdspaPageDefinition {
    static id = "operations.dashboard";
    static version = "1.0.0";
    static path = "/operations";
    static methods = ["GET"];
    static view = "sdspa.pages.operations-dashboard";
    static layout = "layouts.sdspa.dashboard";
    static target = "#app";
    static layoutTarget = "#rn-layout";
    static middleware = ["web"];
    static modules = ["operations-dashboard"];
    static regions = ["notification-region"];
    static morph = true;
    static preserveScroll = true;
    static titleStrategy = "server";
    static cache = { enabled: true, private: true, ttlMs: 30000 };
    static prefetch = { enabled: true, mode: "intent" };
    static security = { sameOrigin: true, allowInlineScripts: false, allowedModulePrefixes: ["#", "/assets/js/"] };
    static variables = {
        title: { type: "string", required: false, maxBytes: 256, default: "OperationsDashboard" },
        content: { type: "string", required: false, maxBytes: 1048576, default: "" },
    };
    static async data({ params, request, signal }) {
        signal?.throwIfAborted?.();
        return { title: "OperationsDashboard", content: "", params, requestId: request?.id || null };
    }
    static title({ data }) {
        return data?.document?.title || data?.title || "OperationsDashboard";
    }
}
