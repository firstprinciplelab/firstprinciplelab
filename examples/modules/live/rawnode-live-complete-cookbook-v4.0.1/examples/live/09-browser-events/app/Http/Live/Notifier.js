"use strict";
import { LiveComponent, action } from "#live";
export default class Notifier extends LiveComponent {
    static key = "notifier";
    static explicitActions = true;
    static actions = { notify: action() };
    async mount() {
        await super.mount({ sent: 0 });
    }
    notify(message = "Saved") {
        const safe = String(message).slice(0, 160);
        this.state.sent += 1;
        this.dispatchBrowserEvent("notification:created", { message: safe, count: this.state.sent });
    }
    async renderInner() {
        return `<button rn-click="notify('Saved')">Notify</button>`;
    }
}
