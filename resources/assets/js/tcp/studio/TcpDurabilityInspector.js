"use strict";
export class TcpDurabilityInspector {
    constructor(runtime) {
        this.runtime = runtime;
    }
    async snapshot() {
        const value = await this.runtime.catalog();
        return Object.freeze({ definitions: (value.definitions || []).filter((entry) => entry.kind === "durability") });
    }
}
export default TcpDurabilityInspector;
