"use strict";
export class TcpStudioRuntime {
    constructor(options = {}) {
        this.base = String(options.base || "").replace(/\/+$/, "");
        this.token = String(options.token || "");
        this.snapshotValue = options.snapshot || null;
        this.controller = new AbortController();
    }
    headers() {
        return this.token ? { authorization: `Bearer ${this.token}` } : {};
    }
    async request(path) {
        const response = await fetch(`${this.base}${path}`, {
            headers: this.headers(),
            signal: this.controller.signal,
            cache: "no-store",
            credentials: "same-origin",
        });
        if (!response.ok) throw new Error(`TCP Studio request failed with ${response.status}.`);
        return response.json();
    }
    doctor() {
        return this.request("/internal/tcp-studio/doctor");
    }
    catalog() {
        return this.request("/internal/tcp-studio/catalog");
    }
    snapshot() {
        return this.snapshotValue || Object.freeze({ transport: "http-or-websocket-control-plane", rawTcp: false });
    }
    close() {
        this.controller.abort();
    }
}
export default TcpStudioRuntime;
