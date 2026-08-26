"use strict";

function createLogger(level = "info") {
    const levels = { debug: 10, info: 20, warn: 30, error: 40 };
    const threshold = levels[level] || 20;
    function log(lvl, msg, meta) {
        if ((levels[lvl] || 99) < threshold) return;
        const rec = Object.assign({ ts: new Date().toISOString(), level: lvl, msg }, meta || {});
        try {
            // redact common secrets
            const s = JSON.stringify(rec, (k, v) => {
                if (/(pass|secret|token|key)/i.test(k)) return "[REDACTED]";
                return v;
            });
            process.stdout.write(s + "\n");
        } catch (_) {
            /* noop */
        }
    }
    return {
        debug(msg, meta) {
            log("debug", msg, meta);
        },
        info(msg, meta) {
            log("info", msg, meta);
        },
        warn(msg, meta) {
            log("warn", msg, meta);
        },
        error(msg, meta) {
            log("error", msg, meta);
        },
    };
}

module.exports = { createLogger };


