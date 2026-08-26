"use strict";
import { LiveComponent, action } from "#live";
export default class RoomCounter extends LiveComponent {
    static key = "room-counter";
    static explicitActions = true;
    static actions = { increment: action() };
    static shouldBroadcast = true;
    static broadcastRoom = "public.examples.room-counter";
    static broadcastFields = ["count"];
    async mount(props = {}) {
        await super.mount({ count: Number(props.count || 0), internalNote: "never broadcast" });
    }
    increment() {
        this.state.count += 1;
    }
    async renderInner() {
        return `<output>${this.state.count}</output>`;
    }
}
