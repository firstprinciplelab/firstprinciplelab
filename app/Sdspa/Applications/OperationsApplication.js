"use strict";
import { SdspaApplicationDefinition } from "#sdspa/studio/index.js";
export default class OperationsApplication extends SdspaApplicationDefinition {
    static id = "operations";
    static basePath = "/operations";
    static preset = "operations";
    static pages = ["operations.dashboard", "workspace.project"];
    static layouts = ["dashboard", "workspace"];
    static regions = ["application-navigation", "notification-region", "workspace-toolbar"];
    static modules = ["operations-dashboard", "workspace-project"];
    static integrations = ["live-sdspa-integration", "editor-sdspa-integration", "reactive-sdspa-integration"];
    static middleware = ["web", "auth"];
}
