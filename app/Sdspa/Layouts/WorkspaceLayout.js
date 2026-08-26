"use strict";
import { SdspaLayoutDefinition } from "#sdspa/studio/index.js";
export default class WorkspaceLayout extends SdspaLayoutDefinition {
    static id = "workspace";
    static version = "1.0.0";
    static view = "layouts.sdspa.workspace";
    static target = "#rn-layout";
    static pageTarget = "#app";
    static compatibilityKey = "workspace:v1";
    static regions = ["application-navigation", "workspace-toolbar", "notification-region"];
    static assets = ["application-style"];
    static modules = [];
    static security = { sameOrigin: true, allowInlineScripts: false };
}
