"use strict";
import { SdspaIntegrationDefinition } from "#sdspa/studio/index.js";
export default class LiveSdspaIntegration extends SdspaIntegrationDefinition {
    static id = "live-sdspa-integration";
    static runtime = "live";
    static owner = "live";
    static module = "#sdspa-app/integrations/live-sdspa-integration";
    static dependencies = [];
    static activate = "activate";
    static deactivate = "deactivate";
    static required = false;
    static metadata = { navigationAuthority: false, stateDomains: [] };
}
