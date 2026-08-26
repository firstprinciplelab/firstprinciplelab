"use strict";
import { SdspaModuleDefinition } from "#sdspa/studio/index.js";
export default class DocumentationSearchModule extends SdspaModuleDefinition {
    static id = "documentation-search";
    static specifier = "#sdspa-app/modules/documentation-search";
    static mount = "mount";
    static unmount = "unmount";
    static dependencies = [];
    static required = true;
    static timeoutMs = 15000;
    static owner = "sdspa:page";
}
