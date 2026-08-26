"use strict";
import { SdspaLayoutDefinition } from "#sdspa/studio/index.js";
export default class DashboardLayout extends SdspaLayoutDefinition {
    static id = "dashboard";
    static version = "1.0.0";
    static view = "layouts.sdspa.dashboard";
    static target = "#rn-layout";
    static pageTarget = "#app";
    static compatibilityKey = "dashboard:v1";
    static regions = ["application-navigation", "notification-region"];
    static assets = ["application-style"];
    static modules = [];
    static security = { sameOrigin: true, allowInlineScripts: false };
}
