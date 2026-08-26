"use strict";
// app/Sdspa/Layouts/DocumentationLayout.js
import { SdspaLayoutDefinition } from "#sdspa/studio/index.js";
export default class DocumentationLayout extends SdspaLayoutDefinition {
    static id = "documentation";
    static version = "1.0.0";
    static view = "layouts.sdspa.docs";
    static target = "#rn-layout";
    static pageTarget = "#app";
    static compatibilityKey = "documentation:v1";
    static regions = ["documentation-sidebar", "application-navigation", "notification-region"];
    static assets = ["documentation-style"];
    static modules = [];
    static security = { sameOrigin: true, allowInlineScripts: false };
}
