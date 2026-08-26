"use strict";
import { SdspaRegionDefinition } from "#sdspa/studio/index.js";
export default class DocumentationSidebarRegion extends SdspaRegionDefinition {
    static id = "documentation-sidebar";
    static selector = "#layout-menu";
    static mode = "morph";
    static required = true;
    static persistent = true;
    static owner = "sdspa:region:documentation-sidebar";
}
