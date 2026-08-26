'use strict';

import { defineFrontendCommand } from '../generation/frontend/FrontendCommandFactory.js';

export default defineFrontendCommand({
  name: "make:frontend-view",
  signature: "make:frontend-view {name} {--dry-run} {--force}",
  description: "Generate a browser DOM view module.",
  operation: "generate",
  artifact: "view",
  aliases: Object.freeze([]),
});
