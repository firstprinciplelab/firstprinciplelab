'use strict';

import { defineFrontendCommand } from '../generation/frontend/FrontendCommandFactory.js';

export default defineFrontendCommand({
  name: "make:frontend-router",
  signature: "make:frontend-router {name} {--dry-run} {--force}",
  description: "Generate a frontend Router factory.",
  operation: "generate",
  artifact: "router",
  aliases: Object.freeze([]),
});
