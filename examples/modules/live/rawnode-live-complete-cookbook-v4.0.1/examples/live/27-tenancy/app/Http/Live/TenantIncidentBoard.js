"use strict";
import { LiveComponent, action } from "#live";

export default class TenantIncidentBoard extends LiveComponent {
    static key = "tenant-incident-board";
    static explicitActions = true;
    static actions = { createIncident: action() };
    static shouldPersist = true;
    static persistScope = "room";
    static persistKey = "rawnode:live:tenant-incidents";
    static persistFields = ["incidents"];
    static shouldBroadcast = true;
    static broadcastFields = ["incidents"];

    async mount(props = {}) {
        const tenantId = String(this.ctx?.tenantId || props.tenantId || "");
        if (!tenantId)
            throw Object.assign(new Error("Tenant context required."), { code: "LIVE_TENANT_REQUIRED", status: 403 });
        this.room = `tenant.${tenantId}.incidents`;
        await super.mount({ tenantId, incidents: [] });
    }

    createIncident(title) {
        this.state.incidents.push({ id: `i-${this.state.incidents.length + 1}`, title: String(title).slice(0, 160) });
    }
}
