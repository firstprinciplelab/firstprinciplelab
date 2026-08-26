'use strict';

// src/submodules/logger/index.js

import fs from "node:fs";
import path from "node:path";

class Logger {
    constructor(options = {}) {
        this.options = {
            dir: "./logs",
            filename: "app.json.log",
            batchSize: 100,
            flushInterval: 1000,
            ...options
        };

        // 1. Ensure Directory Exists (Sync)
        try {
            if (!fs.existsSync(this.options.dir)) {
                fs.mkdirSync(this.options.dir, { recursive: true });
            }
        } catch (e) { /* ignore race conditions */ }

        this.filepath = path.join(this.options.dir, this.options.filename);

        // 2. Open Stream
        this.stream = fs.createWriteStream(this.filepath, { flags: 'a' });

        this._buffer = [];
        this._timer = setInterval(() => this.flush(), this.options.flushInterval);

        // Safety flush on crash
        process.on("exit", () => this.flushSync());
    }

    log(level, message, meta = {}) {
        const entry = { ts: Date.now(), lvl: level, msg: message, ...meta };
        this._buffer.push(JSON.stringify(entry));
        if (this._buffer.length >= this.options.batchSize) this.flush();
    }

    info(msg, meta) { this.log("INFO", msg, meta); }
    error(msg, meta) { this.log("ERROR", msg, meta); }
    warn(msg, meta) { this.log("WARN", msg, meta); }
    debug(msg, meta) { this.log("DEBUG", msg, meta); }

    flush() {
        if (this._buffer.length === 0) return;
        const chunk = this._buffer.join("\n") + "\n";
        this._buffer = [];
        this.stream.write(chunk);
    }

    /**
     * Synchronous Flush (Critical for Tests)
     * Bypasses the stream and writes directly to the file descriptor.
     */
    flushSync() {
        if (this._buffer.length === 0) return;
        const chunk = this._buffer.join("\n") + "\n";
        this._buffer = [];
        try {
            fs.writeSync(this.stream.fd, chunk);
        } catch (e) {
            console.error("Logger Flush Error:", e);
        }
    }
}

export default Logger;
