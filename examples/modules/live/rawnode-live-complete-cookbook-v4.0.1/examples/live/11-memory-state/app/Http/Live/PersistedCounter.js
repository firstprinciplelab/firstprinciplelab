"use strict";
import { LiveComponent, action } from "#live";
export default class PersistedCounter extends LiveComponent {
    static key = "persisted-counter";
    static explicitActions = true;
    static actions = { increment: action(), reset: action() };
    static shouldPersist = true;
    static persistScope = "room";
    static persistKey = "rawnode:live:cookbook:persisted-counter";
    static persistFields = ["count"];
    async mount(props = {}) {
        await super.mount({
            count: Number(props.count || 0),
            temporaryLabel: String(props.temporaryLabel || "local render"),
        });
    }
    increment() {
        this.state.count += 1;
    }
    reset() {
        this.state.count = 0;
    }
    async renderInner() {
        return `<output>${this.state.count}</output>`;
    }
}
