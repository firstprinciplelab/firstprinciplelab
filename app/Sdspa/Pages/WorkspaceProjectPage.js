"use strict";
import { SdspaPageDefinition } from "#sdspa/studio/index.js";
export default class WorkspaceProjectPage extends SdspaPageDefinition {
    static id = "workspace.project";
    static version = "1.0.0";
    static path = "/workspace/:projectId";
    static methods = ["GET"];
    static view = "sdspa.pages.workspace-project";
    static layout = "layouts.sdspa.workspace";
    static target = "#app";
    static layoutTarget = "#rn-layout";
    static middleware = ["web"];
    static modules = ["workspace-project"];
    static regions = ["workspace-toolbar", "notification-region"];
    static morph = true;
    static preserveScroll = true;
    static titleStrategy = "server";
    static cache = { enabled: true, private: true, ttlMs: 30000 };
    static prefetch = { enabled: true, mode: "intent" };
    static security = { sameOrigin: true, allowInlineScripts: false, allowedModulePrefixes: ["#", "/assets/js/"] };
    static variables = {
        title: { type: "string", required: false, maxBytes: 256, default: "WorkspaceProject" },
        content: { type: "string", required: false, maxBytes: 1048576, default: "" },
        project: { type: "object", required: false, maxBytes: 262144, default: {} },
    };
    static async data({ params, request, signal }) {
        signal?.throwIfAborted?.();
        return { title: "WorkspaceProject", content: "", params, requestId: request?.id || null };
    }
    static title({ data }) {
        return data?.document?.title || data?.title || "WorkspaceProject";
    }
}
