// src/live/src/spa/SpaRenderer.js
"use strict";

import { renderUrlToHtml } from "./MemoryHttp.js";

export class SpaRenderer {
    constructor(app) {
        this.app = app;
    }

    async render(url, { cookie = "", maxRedirects = 5 } = {}) {
        const kernel = this.app.resolve("Kernel");

        const startUrl = String(url || "");
        let currentUrl = startUrl;
        let redirects = 0;

        let last = null;

        while (redirects <= maxRedirects) {
        const res = await renderUrlToHtml(kernel, currentUrl, { cookie, spa: true, method: "GET" });

            last = res;

            const code = Number(res?.statusCode || 0);
            const headers = res && typeof res.headers === "object" && res.headers ? res.headers : {};
            const location = headers.location || headers.Location || null;

            if (isRedirectStatus(code) && location) {
                currentUrl = normalizeRedirectUrl(currentUrl, location);
                redirects++;
                continue;
            }

            break;
        }

        const html = String(last?.html || "");
        const title = extractTitle(html);

        return {
            html,
            title,

            // ✅ redirect metadata
            url: currentUrl,
            redirected: currentUrl !== startUrl,
            redirectCount: redirects,

            // ✅ passthrough (useful for debugging)
            statusCode: last?.statusCode || 200,
            headers: last?.headers || {},
        };
    }
}

function isRedirectStatus(code) {
    return code === 301 || code === 302 || code === 303 || code === 307 || code === 308;
}

function normalizeRedirectUrl(basePath, location) {
    const loc = String(location || "").trim();
    if (!loc) return String(basePath || "");

    try {
        // basePath like "/admin"
        const base = new URL(String(basePath || "/"), "http://rawnode.local");
        const u = new URL(loc, base);
        return u.pathname + u.search + u.hash;
    } catch (_) {
        if (loc.startsWith("/")) return loc;
        return "/" + loc;
    }
}

function extractTitle(html) {
    const m = String(html).match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    return m ? m[1].replace(/\s+/g, " ").trim() : "";
}
