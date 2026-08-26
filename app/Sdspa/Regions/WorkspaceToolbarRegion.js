"use strict";
import { SdspaRegionDefinition } from "#sdspa/studio/index.js";
export default class WorkspaceToolbarRegion extends SdspaRegionDefinition {
    static id = "workspace-toolbar";
    static selector = "#workspace-toolbar";
    static mode = "morph";
    static required = true;
    static persistent = true;
    static owner = "sdspa:region:workspace-toolbar";
}
