"use strict";
import { LiveComponent, action } from "#live";
export default class SafeTenantIncidentBoard extends LiveComponent {
    static key = "safe-tenant-incident-board";
    static explicitActions = true;
    static actions = { createIncident: action() };
    static shouldPersist = true;
    static persistScope = "room";
    static persistFields = ["incidents"];
    static shouldBroadcast = true;
    static broadcastFields = ["incidents"];
    async mount() {
        if (!this.tenantId)
            throw Object.assign(new Error("Tenant context required."), { code: "LIVE_TENANT_REQUIRED", status: 403 });
        await super.mount({ tenantId: String(this.tenantId), incidents: [] });
    }
    getBroadcastRoom() {
        return `tenant.${this.tenantId}.incidents`;
    }
    _persistBaseKey() {
        return `rawnode:live:tenant:${this.tenantId}:incidents`;
    }
    createIncident(title) {
        this.state.incidents.push({ id: `i-${this.state.incidents.length + 1}`, title: String(title).slice(0, 160) });
    }
}
