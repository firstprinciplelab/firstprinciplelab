"use strict";
import fs from "fs";
import path from "path";
import { err } from "./errors.js";

// moved import for fs// moved import for path// moved import for { err }

function watchFiles(paths, opts) {
    const options = opts && typeof opts === "object" ? opts : {};
    const debounceMs = Number.isInteger(options.debounceMs) ? options.debounceMs : 100;
    const signal = options.signal;
    const onChange = typeof options.onChange === "function" ? options.onChange : () => {};

    const files = Array.isArray(paths) ? paths.slice() : [paths];
    const normalized = Array.from(new Set(files.map((p) => path.resolve(p))));

    const timers = new Map();
    const watchers = [];

    function emitDebounced(file, evt) {
        let t = timers.get(file);
        if (t) clearTimeout(t);
        t = setTimeout(() => {
            timers.delete(file);
            try {
                onChange(file, evt);
            } catch (_) {}
        }, debounceMs);
        if (typeof t.unref === "function") t.unref();
        timers.set(file, t);
    }

    for (let i = 0; i < normalized.length; i += 1) {
        const file = normalized[i];
        try {
            const w = fs.watch(file, { persistent: false }, (eventType) => {
                emitDebounced(file, eventType);
            });
            watchers.push(w);
        } catch (e) {
            throw err("ERR_WATCH", "Failed to watch file", { file, message: e.message });
        }
    }

    const closeAll = () => {
        for (let i = 0; i < watchers.length; i += 1) {
            try {
                watchers[i].close();
            } catch (_) {}
        }
        timers.forEach((t) => clearTimeout(t));
        timers.clear();
    };

    if (signal && typeof signal.addEventListener === "function") {
        if (signal.aborted === true) closeAll();
        else signal.addEventListener("abort", closeAll, { once: true });
    }

    return { close: closeAll };
}

function watchDir(root, pattern, opts) {
    const options = opts && typeof opts === "object" ? opts : {};
    const debounceMs = Number.isInteger(options.debounceMs) ? options.debounceMs : 100;
    const signal = options.signal;
    const onBatch = typeof options.onBatch === "function" ? options.onBatch : () => {};
   // moved import for path
   // moved import for fs

    const dir = path.resolve(root);
    const pending = new Map(); // file -> last event
    let timer = null;

    function flush() {
        const files = Array.from(pending.keys());
        pending.clear();
        if (files.length === 0) return;
        try {
            onBatch(files);
        } catch (_) {}
    }

    function schedule() {
        if (timer) clearTimeout(timer);
        timer = setTimeout(flush, debounceMs);
        if (typeof timer.unref === "function") timer.unref();
    }

    let watcher;
    try {
        watcher = fs.watch(dir, { persistent: false }, (evt, filename) => {
            if (typeof filename === "string" && filename.length > 0) {
                const abs = path.join(dir, filename);
                pending.set(abs, evt || "change");
                schedule();
            }
        });
    } catch (e) {
       // moved import for { err }
        throw err("ERR_WATCH_DIR", "Failed to watch directory", { root: dir, message: e.message });
    }

    const close = () => {
        if (watcher) {
            try {
                watcher.close();
            } catch (_) {}
        }
        if (timer) {
            clearTimeout(timer);
            timer = null;
        }
        pending.clear();
    };

    if (signal && typeof signal.addEventListener === "function") {
        if (signal.aborted === true) close();
        else signal.addEventListener("abort", close, { once: true });
    }

    return { close };
}

export default { watchFiles, watchDir };
export  { watchFiles, watchDir };


