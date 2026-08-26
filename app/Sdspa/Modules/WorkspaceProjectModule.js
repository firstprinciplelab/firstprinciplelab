"use strict";
import { SdspaModuleDefinition } from "#sdspa/studio/index.js";
export default class WorkspaceProjectModule extends SdspaModuleDefinition {
    static id = "workspace-project";
    static specifier = "#sdspa-app/modules/workspace-project";
    static mount = "mount";
    static unmount = "unmount";
    static dependencies = [];
    static required = true;
    static timeoutMs = 15000;
    static owner = "sdspa:page";
}
