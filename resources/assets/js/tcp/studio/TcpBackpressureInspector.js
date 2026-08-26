"use strict";
export class TcpBackpressureInspector {
    constructor(runtime) {
        this.runtime = runtime;
    }
    async snapshot() {
        const value = await this.runtime.doctor();
        return Object.freeze({ area: "backpressure", value: value.validation?.analyses?.backpressure || null });
    }
}
export default TcpBackpressureInspector;
