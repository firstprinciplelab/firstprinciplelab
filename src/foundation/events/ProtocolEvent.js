"use strict";

import { Event } from "./Event.js";

export class ProtocolEvent extends Event {
    constructor(payload = {}, meta = {}) {
        super(payload);
        this.protocol = meta.protocol || "app";
        this.connection = meta.connection || null;
        this.transport = meta.transport || null;
    }
}
