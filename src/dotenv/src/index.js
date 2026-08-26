#!/usr/bin/env node
import DotenvClass from "./submodules/app/index.js";

// Single shared instance
const dotenv = new DotenvClass();

// ESM exports
export default dotenv;
export { DotenvClass as Dotenv, dotenv };
export { ConfigSnapshot, createConfigSnapshot, diffSnapshots, commitSnapshotToProcessEnv } from "./submodules/snapshot/index.js";
export { classifyKey, mask, redactValue, redactEntry, maskConfig, createRedactor, redactDiagnostic } from "./submodules/redact/index.js";
export { validateEnterprisePolicy } from "./submodules/policy/index.js";
export { enforceRemoteSourcePolicy } from "./submodules/remote-policy/index.js";
export { SOURCE_ROLE_ORDER, createSourcePlan, mergeLayerMaps, overlayProcessEnvironment, sourcePlanAcceptsEvent, summarizeSourcePlan } from "./submodules/source-plan/index.js";
export { expand as expandLayeredEnvironment } from "./submodules/expander/index.js";

// CJS interop
// Allows: const { dotenv } = require('rawnode-dotenv')
export const __esModule = true; // ensures proper interop flags
// eslint-disable-next-line no-undef
if (typeof module !== "undefined") {
  module.exports = {
    default: dotenv,
    Dotenv: DotenvClass,
    dotenv,
  };
}

