"use strict";
export class TcpPresenceInspector {
    constructor(runtime) {
        this.runtime = runtime;
    }
    async snapshot() {
        const value = await this.runtime.catalog();
        return Object.freeze({ definitions: (value.definitions || []).filter((entry) => entry.kind === "presence") });
    }
}
export default TcpPresenceInspector;
