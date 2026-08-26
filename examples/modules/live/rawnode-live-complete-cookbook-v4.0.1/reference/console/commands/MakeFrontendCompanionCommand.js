'use strict';

import { defineFrontendCommand } from '../generation/frontend/FrontendCommandFactory.js';

export default defineFrontendCommand({
  name: "make:frontend-companion",
  signature: "make:frontend-companion {name} {--dry-run} {--force}",
  description: "Generate a distinct client companion for a server LiveComponent.",
  operation: "generate",
  artifact: "companion",
  aliases: Object.freeze([]),
});
