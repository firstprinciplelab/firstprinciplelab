'use strict';

import { defineFrontendCommand } from '../generation/frontend/FrontendCommandFactory.js';

export default defineFrontendCommand({
  name: "make:frontend-resource",
  signature: "make:frontend-resource {name} {--dry-run} {--force}",
  description: "Generate a reactive resource module.",
  operation: "generate",
  artifact: "resource",
  aliases: Object.freeze([]),
});
