"use strict";
export class TcpRouteInspector {
    constructor(runtime) {
        this.runtime = runtime;
    }
    async all() {
        const value = await this.runtime.catalog();
        return (value.definitions || []).filter((entry) =>
            ["rpc", "command", "event", "broadcast"].includes(entry.kind)
        );
    }
}
export default TcpRouteInspector;
