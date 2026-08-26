'use strict';

import { defineFrontendCommand } from '../generation/frontend/FrontendCommandFactory.js';

export default defineFrontendCommand({
  name: "make:frontend-policy",
  signature: "make:frontend-policy {name} {--dry-run} {--force}",
  description: "Generate a frontend authorization policy.",
  operation: "generate",
  artifact: "policy",
  aliases: Object.freeze([]),
});
