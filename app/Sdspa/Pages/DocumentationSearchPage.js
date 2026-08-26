"use strict";
import { SdspaPageDefinition } from "#sdspa/studio/index.js";
export default class DocumentationSearchPage extends SdspaPageDefinition {
    static id = "documentation.search";
    static version = "1.0.0";
    static path = "/docs/search";
    static methods = ["GET"];
    static view = "sdspa.pages.documentation-search";
    static layout = "layouts.sdspa.documentation";
    static target = "#app";
    static layoutTarget = "#rn-layout";
    static middleware = ["web"];
    static modules = ["documentation-search"];
    static regions = ["documentation-sidebar"];
    static morph = true;
    static preserveScroll = true;
    static titleStrategy = "server";
    static cache = { enabled: true, private: false, ttlMs: 30000 };
    static prefetch = { enabled: true, mode: "intent" };
    static security = { sameOrigin: true, allowInlineScripts: false, allowedModulePrefixes: ["#", "/assets/js/"] };
    static variables = {
        title: { type: "string", required: false, maxBytes: 256, default: "DocumentationSearch" },
        content: { type: "string", required: false, maxBytes: 1048576, default: "" },
    };
    static async data({ params, request, signal }) {
        signal?.throwIfAborted?.();
        return { title: "DocumentationSearch", content: "", params, requestId: request?.id || null };
    }
    static title({ data }) {
        return data?.document?.title || data?.title || "DocumentationSearch";
    }
}
