"use strict";
import { LiveComponent, action } from "#live";
export default class WorkshopDashboard extends LiveComponent {
    static key = "workshop-dashboard";
    static view = "live.workshop.dashboard";
    static explicitActions = true;
    static actions = { refresh: action(), simulateActivity: action() };
    static shouldPersist = true;
    static persistScope = "room";
    static persistKey = "rawnode:live:workshop:dashboard";
    static persistFields = ["refreshes", "activity"];
    static shouldBroadcast = true;
    static broadcastFields = ["refreshes", "activity"];
    async mount(props = {}) {
        this.room = "public.workshop.dashboard";
        await super.mount({ refreshes: Number(props.refreshes || 0), activity: [] });
    }
    refresh() {
        this.state.refreshes += 1;
    }
    simulateActivity() {
        this.state.activity.unshift({
            id: `activity-${Date.now()}`,
            message: `Refresh ${this.state.refreshes}`,
            at: new Date().toISOString(),
        });
        this.state.activity = this.state.activity.slice(0, 20);
    }
}
