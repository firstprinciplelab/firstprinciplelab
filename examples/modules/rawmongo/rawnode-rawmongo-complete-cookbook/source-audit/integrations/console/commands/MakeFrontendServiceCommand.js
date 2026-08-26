'use strict';

import { defineFrontendCommand } from '../generation/frontend/FrontendCommandFactory.js';

export default defineFrontendCommand({
  name: "make:frontend-service",
  signature: "make:frontend-service {name} {--dry-run} {--force}",
  description: "Generate a frontend application service.",
  operation: "generate",
  artifact: "service",
  aliases: Object.freeze([]),
});
