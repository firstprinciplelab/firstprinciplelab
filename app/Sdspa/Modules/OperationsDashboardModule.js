"use strict";
import { SdspaModuleDefinition } from "#sdspa/studio/index.js";
export default class OperationsDashboardModule extends SdspaModuleDefinition {
    static id = "operations-dashboard";
    static specifier = "#sdspa-app/modules/operations-dashboard";
    static mount = "mount";
    static unmount = "unmount";
    static dependencies = [];
    static required = true;
    static timeoutMs = 15000;
    static owner = "sdspa:page";
}
