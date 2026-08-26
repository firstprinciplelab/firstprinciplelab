'use strict';

import { defineFrontendCommand } from '../generation/frontend/FrontendCommandFactory.js';

export default defineFrontendCommand({
  name: "make:frontend-repository",
  signature: "make:frontend-repository {name} {--dry-run} {--force}",
  description: "Generate a frontend repository.",
  operation: "generate",
  artifact: "repository",
  aliases: Object.freeze([]),
});
