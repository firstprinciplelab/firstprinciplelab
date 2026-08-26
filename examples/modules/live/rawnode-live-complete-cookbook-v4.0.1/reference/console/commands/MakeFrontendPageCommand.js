'use strict';

import { defineFrontendCommand } from '../generation/frontend/FrontendCommandFactory.js';

export default defineFrontendCommand({
  name: "make:frontend-page",
  signature: "make:frontend-page {name} {--dry-run} {--force}",
  description: "Generate a frontend page definition.",
  operation: "generate",
  artifact: "page",
  aliases: Object.freeze([]),
});
