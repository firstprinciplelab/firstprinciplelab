"use strict";
import { SdspaPageDefinition } from "#sdspa/studio/index.js";
export default class LoginPage extends SdspaPageDefinition {
    static id = "auth.login";
    static version = "1.0.0";
    static path = "/login";
    static methods = ["GET"];
    static view = "sdspa.pages.login";
    static layout = "layouts.sdspa.authentication";
    static target = "#app";
    static layoutTarget = "#rn-layout";
    static middleware = ["web"];
    static modules = ["login-page"];
    static regions = [];
    static morph = true;
    static preserveScroll = true;
    static titleStrategy = "server";
    static cache = { enabled: true, private: false, ttlMs: 30000 };
    static prefetch = { enabled: true, mode: "intent" };
    static security = { sameOrigin: true, allowInlineScripts: false, allowedModulePrefixes: ["#", "/assets/js/"] };
    static variables = {
        title: { type: "string", required: false, maxBytes: 256, default: "Login" },
        content: { type: "string", required: false, maxBytes: 1048576, default: "" },
    };
    static async data({ params, request, signal }) {
        signal?.throwIfAborted?.();
        return { title: "Login", content: "", params, requestId: request?.id || null };
    }
    static title({ data }) {
        return data?.document?.title || data?.title || "Login";
    }
}
