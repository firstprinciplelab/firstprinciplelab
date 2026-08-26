"use strict";
export class TcpConnectionInspector {
    constructor(runtime) {
        this.runtime = runtime;
    }
    async snapshot() {
        const value = await this.runtime.doctor();
        return Object.freeze({ area: "connections", value: value.runtime?.health || value.runtime || null });
    }
}
export default TcpConnectionInspector;
