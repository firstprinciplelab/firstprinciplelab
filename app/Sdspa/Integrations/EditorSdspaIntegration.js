"use strict";
import { SdspaIntegrationDefinition } from "#sdspa/studio/index.js";
export default class EditorSdspaIntegration extends SdspaIntegrationDefinition {
    static id = "editor-sdspa-integration";
    static runtime = "editor";
    static owner = "editor";
    static module = "#sdspa-app/integrations/editor-sdspa-integration";
    static dependencies = [];
    static activate = "activate";
    static deactivate = "deactivate";
    static required = false;
    static metadata = { navigationAuthority: false, stateDomains: [] };
}
