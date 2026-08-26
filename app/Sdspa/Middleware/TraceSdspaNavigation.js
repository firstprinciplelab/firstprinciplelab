"use strict";
export default class TraceSdspaNavigation {
    async handle(req, res, next) {
        req.sdspaTraceStartedAt = performance.now();
        try {
            return await next();
        } finally {
            req.app?.resolve?.("events")?.dispatch?.("sdspa:navigation:handled", {
                url: req.url,
                durationMs: performance.now() - req.sdspaTraceStartedAt,
            });
        }
    }
}
