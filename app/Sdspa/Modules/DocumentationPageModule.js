"use strict";
import { SdspaModuleDefinition } from "#sdspa/studio/index.js";
export default class DocumentationPageModule extends SdspaModuleDefinition {
    static id = "documentation-page";
    static specifier = "/assets/js/sdspa/app/modules/documentation-page.js"; // "#sdspa-app/modules/documentation-page";
    static mount = "mount";
    static unmount = "unmount";
    static dependencies = [];
    static required = true;
    static timeoutMs = 15000;
    static owner = "sdspa:page";
}
