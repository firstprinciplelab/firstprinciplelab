'use strict';

import { fileURLToPath } from "node:url";
import { dirname } from "node:path";

import snapshot from "./configs/config.js";
import { config } from "./index.js";

// Resolve __dirname in ESM
const __filename = fileURLToPath(import.meta.url);
const __dirname  = dirname(__filename);

// ---------------------------------------------------------------------------
// Load immutable snapshot into the Config engine
// ---------------------------------------------------------------------------
config.loadSnapshot(snapshot, {
  cwd: __dirname,

  env: process.env.NODE_ENV || "development",

  // Environment variable overlaying:
  // RAWNODE__APP__NAME → app.name
  envOverlayPrefix: "RAWNODE__",
  envOverlayDelim:  "__",

  watch: false,
  strict: true,
  redactDiffOnReload: true,

  // allowSet: true,   // opt-in runtime mutation layer
});

// Freeze compiled snapshot (immutable read path)
config.freeze();


// ---------------------------------------------------------------------------
// Usage
// ---------------------------------------------------------------------------
const app = config("app");
console.log("App name:", app.get("name"));


