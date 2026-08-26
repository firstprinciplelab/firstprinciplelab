"use strict";
import { SdspaIntegrationDefinition } from "#sdspa/studio/index.js";
export default class ReactiveSdspaIntegration extends SdspaIntegrationDefinition {
    static id = "reactive-sdspa-integration";
    static runtime = "reactive";
    static owner = "reactive";
    static module = "#sdspa-app/integrations/reactive-sdspa-integration";
    static dependencies = [];
    static activate = "activate";
    static deactivate = "deactivate";
    static required = false;
    static metadata = { navigationAuthority: false, stateDomains: [] };
}
