"use strict";

import { getDocsRuntime } from "#services/Docs/DocsRuntime.js";
import { DocsNotFoundError } from "#services/Docs/DocsError.js";
import { escapeHtml, safeJson } from "#services/Docs/DocsSecurity.js";

export default class OfficialDocsController {
    static dependencies = ["app"];

    constructor(app = null) {
        this.app = app;
    }

    async redirectToCurrent(_req, res) {
        const runtime = await this.runtime();
        return redirect(res, `/docs/${runtime.config.defaultVersion}`, 302);
    }

    async home(req, res) {
        return await this.renderPath(req, res, `/docs/${this.version(req)}`);
    }
    async rawmongo(req, res) {
        return await this.renderPath(req, res, `/docs/${this.version(req)}/rawmongo`);
    }
    async versionPage(req, res) {
        return await this.renderPath(req, res, `/docs/${this.version(req)}`);
    }
    async section(req, res) {
        return await this.renderPath(req, res, `/docs/${this.version(req)}/${param(req, "section")}`);
    }
    async page(req, res) {
        return await this.renderPath(
            req,
            res,
            `/docs/${this.version(req)}/${param(req, "section")}/${param(req, "page")}`
        );
    }

    async renderPath(req, res, pathname) {
        const started = performanceNow();
        const runtime = await this.runtime();
        let entry;
        try {
            entry = runtime.catalog.resolvePath(pathname);
        } catch (error) {
            if (error instanceof DocsNotFoundError || error?.status === 404)
                return await this.notFound(req, res, pathname);
            runtime.metrics.error(error);
            throw error;
        }

        const etag = `"docs-${entry.contentHash || runtime.config.shellBuildId}-${runtime.config.importMapBuildId}"`;
        if (header(req, "if-none-match") === etag) {
            res.status(304);
            res.header("ETag", etag);
            return res.end?.() || res.send?.("");
        }

        const navigation = runtime.navigation;
        const data = {
            title: `${entry.title} — RawNode`,
            description: entry.description,
            canonicalUrl: entry.canonicalUrl,
            docsVersion: entry.version,
            docsLocale: entry.locale,
            docsBase: `/docs/${entry.version}`,
            docsBasePath: `/docs/${entry.version}`,
            docsPage: entry,
            page: entry,
            currentPath: entry.route,
            sidebarHtml: navigation.renderSidebar(entry.route),
            breadcrumbsHtml: navigation.renderBreadcrumbs(entry),
            previousNextHtml: navigation.renderPreviousNext(entry),
            versionOptionsHtml: navigation.renderVersionOptions(entry.version),
            localeOptionsHtml: navigation.renderLocaleOptions(entry.locale),
            editLinkHtml: navigation.renderEditLink(entry),
            docsShellBuild: runtime.config.shellBuildId,
            importMapBuildId: runtime.config.importMapBuildId,
            docsLayoutKey: runtime.config.layoutKey,
            docsTarget: runtime.config.target,
            docsLayoutTarget: runtime.config.layoutTarget,
            docsPageModules: entry.pageModules.join(","),
            docsRegions: entry.regions,
            lastUpdated: entry.lastModified || "Development source",
            runtimeConfigJson: safeJson({
                app: {
                    name: "RawNode Documentation",
                    buildId: runtime.config.shellBuildId,
                    importMapBuildId: runtime.config.importMapBuildId,
                },
                vuexy: {
                    activeMenuSelector: "#layout-menu .menu-link[href]",
                    appTarget: runtime.config.target,
                    layoutTarget: runtime.config.layoutTarget,
                    progressTarget: "#rn-sdspa-progress",
                    announcerTarget: "#rn-sdspa-announcer",
                },
                docs: {
                    pageId: entry.id,
                    version: entry.version,
                    locale: entry.locale,
                    path: entry.route,
                    buildId: runtime.config.shellBuildId,
                },
                sdspa: {
                    enabled: true,
                    target: runtime.config.target,
                    layoutTarget: runtime.config.layoutTarget,
                    morph: false,
                    preserveScroll: true,
                    titleStrategy: "server",
                    navigation: {
                        interceptLinks: true,
                        interceptForms: true,
                        sameOrigin: true,
                        allowedPrefixes: ["/docs"],
                        deny: ["/admin/impersonate", "/__live", "/__internal", "/api"],
                    },
                    lifecycle: { modulesRequired: true, mountTimeoutMs: 15000, unmountTimeoutMs: 5000 },
                    assets: {
                        waitForStyles: true,
                        waitForCriticalImages: true,
                        failFast: true,
                        allowInlineScripts: false,
                    },
                    client: { autoStart: true },
                },
                live: {
                    path: process.env.LIVE_WS_PATH || process.env.WS_PATH || "/ws",
                    debug: process.env.LIVE_DEBUG === "true",
                    protocol: { version: 3, supportedVersions: [3, 2, 1], envelope: false },
                    spa: { enabled: false },
                    browser: {
                        enabled: true,
                        ownership: { defaultOwner: "live" },
                        diagnostics: { enabled: process.env.NODE_ENV !== "production" },
                    },
                },
            }),
            livePageConfigJson: safeJson({
                runtime: "rawnode-live-page",
                version: 4,
                mode: "sdspa",
                target: runtime.config.target,
                layoutTarget: runtime.config.layoutTarget,
                pageModules: entry.pageModules,
                live: {
                    path: process.env.LIVE_WS_PATH || process.env.WS_PATH || "/ws",
                    protocol: { version: 3, supportedVersions: [3, 2, 1] },
                    spa: { enabled: false },
                },
                sdspa: {
                    enabled: true,
                    target: runtime.config.target,
                    layoutTarget: runtime.config.layoutTarget,
                    morph: false,
                    preserveScroll: true,
                    titleStrategy: "server",
                },
            }),
        };

        res.header("ETag", etag);
        if (entry.lastModified) res.header("Last-Modified", new Date(entry.lastModified).toUTCString());
        const cache = runtime.config.cache;
        res.header(
            "Cache-Control",
            cache.maxAge > 0
                ? `public, max-age=${cache.maxAge}, stale-while-revalidate=${cache.staleWhileRevalidate}`
                : "no-store"
        );
        res.header("X-RawNode-Docs-Page", entry.id);
        res.header("X-RawNode-Docs-Build", runtime.config.shellBuildId);

        runtime.metrics.increment("renders_total");
        try {
            const response = await res.docs(entry.view, data, {
                layout: runtime.config.layout,
                toc: true,
                tocDepth: 3,
                components: true,
                trust: "application",
                sdspaTarget: runtime.config.target,
                sdspaLayoutTarget: runtime.config.layoutTarget,
                sdspaLayoutKey: runtime.config.layoutKey,
                sdspaBuild: runtime.config.shellBuildId,
                pageModules: entry.pageModules,
                sdspaRegions: entry.regions,
                morph: runtime.config.morph,
                preserveScroll: runtime.config.preserveScroll,
                titleStrategy: runtime.config.titleStrategy,
            });
            runtime.metrics.observe("render_ms", performanceNow() - started);
            return response;
        } catch (error) {
            runtime.metrics.error(error);
            throw error;
        }
    }

    async notFound(_req, res, pathname) {
        const runtime = await this.runtime();
        res.status(404);
        return await res.docs(
            "docs.errors.not-found",
            {
                title: "Documentation Page Not Found — RawNode",
                description: "The requested RawNode documentation page could not be found.",
                currentPath: pathname,
                docsVersion: runtime.config.defaultVersion,
                docsBase: `/docs/${runtime.config.defaultVersion}`,
                docsBasePath: `/docs/${runtime.config.defaultVersion}`,
                sidebarHtml: runtime.navigation.renderSidebar(""),
                breadcrumbsHtml:
                    '<nav aria-label="Breadcrumb"><ol class="breadcrumb"><li class="breadcrumb-item"><a href="/docs/1.x" data-rn-sdspa>Documentation</a></li><li class="breadcrumb-item active">Not Found</li></ol></nav>',
                previousNextHtml: "",
                versionOptionsHtml: runtime.navigation.renderVersionOptions(runtime.config.defaultVersion),
                localeOptionsHtml: runtime.navigation.renderLocaleOptions(runtime.config.defaultLocale),
                editLinkHtml: "",
                docsShellBuild: runtime.config.shellBuildId,
                importMapBuildId: runtime.config.importMapBuildId,
                docsLayoutKey: runtime.config.layoutKey,
                docsTarget: runtime.config.target,
                docsLayoutTarget: runtime.config.layoutTarget,
                docsPageModules: "docs",
                missingPath: escapeHtml(pathname),
            },
            {
                layout: runtime.config.layout,
                toc: false,
                components: false,
                trust: "application",
                sdspaTarget: runtime.config.target,
                sdspaLayoutTarget: runtime.config.layoutTarget,
                sdspaLayoutKey: runtime.config.layoutKey,
                sdspaBuild: runtime.config.shellBuildId,
                pageModules: ["docs"],
                sdspaRegions: ["#layout-menu"],
                morph: false,
                preserveScroll: true,
            }
        );
    }

    version(req) {
        const fallback = this.app?.resolve?.("config")?.get?.("docs.defaultVersion") || "1.x";
        return String(param(req, "version") || fallback);
    }

    async runtime() {
        const resolved = safeResolve(this.app, "docs");
        const runtime = resolved || getDocsRuntime({ root: this.app?.rootPath || process.cwd() });
        return await runtime.ready();
    }
}

function param(req, name) {
    return req?.params?.[name] ?? req?.param?.(name) ?? null;
}

function header(req, name) {
    const key = String(name || "").toLowerCase();
    return req?.headers?.[key] ?? req?.header?.(key) ?? req?.get?.(key) ?? "";
}

function safeResolve(app, key) {
    try {
        return app?.resolve?.(key) || null;
    } catch {
        return null;
    }
}

function redirect(res, location, status = 302) {
    if (typeof res.redirect === "function") return res.redirect(location, status);
    res.status(status).header("Location", location).header("Cache-Control", "no-store");
    return res.send("");
}

function performanceNow() {
    try {
        return performance.now();
    } catch {
        return Date.now();
    }
}
