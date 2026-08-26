"use strict";
import { LiveComponent, action } from "#live";
import { EnforceAuthenticatedAccess } from "./Middleware/EnforceAuthenticatedAccess.js";
export default class SecureOperations extends LiveComponent {
    static key = "secure-operations";
    static explicitActions = true;
    static actions = {
        view: action().auth().can("live.component.view").middleware(EnforceAuthenticatedAccess),
        update: action().auth().can("live.component.update").middleware(EnforceAuthenticatedAccess),
    };
    async mount() {
        await super.mount({ status: "restricted", updates: 0 });
    }
    view() {
        return this.state.status;
    }
    update() {
        this.state.updates++;
    }
}
