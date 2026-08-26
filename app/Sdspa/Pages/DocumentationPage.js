"use strict";
// app/Sdspa/Pages/DocumentationPage.js
import { SdspaPageDefinition } from "#sdspa/studio/index.js";

import DocumentationPageModule from "#app/Sdspa/Modules/DocumentationPageModule.js";
export default class DocumentationPage extends SdspaPageDefinition {
    static id = "documentation.show";
    static version = "1.0.0";
    static path = "/docs/:slug";
    static methods = ["GET"];
    static view = "sdspa.pages.example";
    static layout = "layouts.sdspa.docs";
    static target = "#app";
    static layoutTarget = "#rn-layout";
    static middleware =  ["web"];
    static modules = [DocumentationPageModule];// ["documentation-page"];
    static regions =  ["documentation-sidebar"];
    static morph = false;
    static preserveScroll = true;
    static titleStrategy = "server";
    static cache = { enabled: true, private: false, ttlMs: 30000 };
    static prefetch = { enabled: true, mode: "intent" };
    static security = { sameOrigin: true, allowInlineScripts: false, allowedModulePrefixes: ["#", "/assets/js/"] };
    static variables = {
        title: { type: "string", required: false, maxBytes: 256, default: "Documentation" },
        content: { type: "string", required: false, maxBytes: 1048576, default: "" },
        document: { type: "object", required: false, maxBytes: 1048576, default: {} },
    };
    static async data({ params, request, signal }) {
        signal?.throwIfAborted?.();
        return { title: "Documentation", content: "", params, requestId: request?.id || null };
    }
    static title({ data }) {
        return data?.document?.title || data?.title || "Documentation";
    }
}
