"use strict";
import { WebSocketIntegrationDefinition } from "#ws/studio/index.js";
export default class EventsIntegration extends WebSocketIntegrationDefinition {
    static id = "events";
    static module = "rawnode-events";
    static bindings = Object.freeze(["events"]);
    static capabilities = Object.freeze(["domain-events", "durable-outbox", "browser-bridge"]);
    static required = false;
}
