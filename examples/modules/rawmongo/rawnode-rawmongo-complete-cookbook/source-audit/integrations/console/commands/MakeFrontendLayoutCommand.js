'use strict';

import { defineFrontendCommand } from '../generation/frontend/FrontendCommandFactory.js';

export default defineFrontendCommand({
  name: "make:frontend-layout",
  signature: "make:frontend-layout {name} {--dry-run} {--force}",
  description: "Generate an import-map-ready .rnv frontend layout.",
  operation: "generate",
  artifact: "layout",
  aliases: Object.freeze([]),
});
