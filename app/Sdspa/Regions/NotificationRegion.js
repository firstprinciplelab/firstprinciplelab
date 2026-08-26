"use strict";
import { SdspaRegionDefinition } from "#sdspa/studio/index.js";
export default class NotificationRegion extends SdspaRegionDefinition {
    static id = "notification-region";
    static selector = "#notification-region";
    static mode = "replace";
    static required = false;
    static persistent = true;
    static owner = "sdspa:region:notification-region";
}
