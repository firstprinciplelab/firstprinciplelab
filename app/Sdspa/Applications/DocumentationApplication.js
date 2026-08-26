"use strict";
// app/Sdspa/Applications/DocumentationApplication.js
import { SdspaApplicationDefinition } from "#sdspa/studio/index.js";
export default class DocumentationApplication extends SdspaApplicationDefinition {
    static id = "documentation";
    static version = "1.0.0";
    static basePath = "/docs";
    static preset = "documentation";
    static pages = ["documentation.index", "documentation.show", "documentation.search"];
    static layouts = ["documentation"];
    static regions = ["documentation-sidebar", "application-navigation", "notification-region"];
    static modules = ["documentation-index", "documentation-page", "documentation-search"];
    static integrations = ["reactive-sdspa-integration"];
    static middleware = ["web"];
    static security = { sameOrigin: true };
}
