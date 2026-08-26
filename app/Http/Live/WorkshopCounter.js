"use strict";
import { LiveComponent, action } from "#live";
export default class WorkshopCounter extends LiveComponent {
    static key = "workshop-counter";
    static view = "live.workshop.counter";
    static explicitActions = true;
    static actions = { increment: action(), decrement: action(), reset: action() };
    async mount(props = {}) {
        await super.mount({ count: Number(props.count || 0), step: Number(props.step || 1) });
    }
    increment() {
        this.state.count += this.state.step;
        this.emit("workshop:counter-changed", { count: this.state.count });
    }
    decrement() {
        this.state.count -= this.state.step;
        this.emit("workshop:counter-changed", { count: this.state.count });
    }
    reset() {
        this.state.count = 0;
    }
}
