"use strict";
import { LiveComponent, action } from "#live";
export default class FullPageDashboard extends LiveComponent {
    static key = "full-page-dashboard";
    static view = "live.full-page-dashboard";
    static explicitActions = true;
    static actions = { refresh: action() };
    async mount(props = {}) {
        await super.mount({ title: String(props.title || "Live Dashboard"), refreshes: 0 });
    }
    refresh() {
        this.state.refreshes++;
    }
}
