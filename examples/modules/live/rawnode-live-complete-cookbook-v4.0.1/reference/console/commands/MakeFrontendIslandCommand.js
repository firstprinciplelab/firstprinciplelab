'use strict';

import { defineFrontendCommand } from '../generation/frontend/FrontendCommandFactory.js';

export default defineFrontendCommand({
  name: "make:frontend-island",
  signature: "make:frontend-island {name} {--dry-run} {--force}",
  description: "Generate an abortable hydration island.",
  operation: "generate",
  artifact: "island",
  aliases: Object.freeze([]),
});
