"use strict";
import { SdspaRegionDefinition } from "#sdspa/studio/index.js";
export default class ApplicationNavigationRegion extends SdspaRegionDefinition {
    static id = "application-navigation";
    static selector = "#application-navigation";
    static mode = "morph";
    static required = true;
    static persistent = true;
    static owner = "sdspa:region:application-navigation";
}
