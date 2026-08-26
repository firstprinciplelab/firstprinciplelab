"use strict";
import { SdspaModuleDefinition } from "#sdspa/studio/index.js";
export default class DocumentationIndexModule extends SdspaModuleDefinition {
    static id = "documentation-index";
    static specifier = "#sdspa-app/modules/documentation-index";
    static mount = "mount";
    static unmount = "unmount";
    static dependencies = [];
    static required = true;
    static timeoutMs = 15000;
    static owner = "sdspa:page";
}
