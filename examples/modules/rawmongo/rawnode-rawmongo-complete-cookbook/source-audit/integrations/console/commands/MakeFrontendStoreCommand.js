'use strict';

import { defineFrontendCommand } from '../generation/frontend/FrontendCommandFactory.js';

export default defineFrontendCommand({
  name: "make:frontend-store",
  signature: "make:frontend-store {name} {--dry-run} {--force}",
  description: "Generate an application store.",
  operation: "generate",
  artifact: "store",
  aliases: Object.freeze([]),
});
