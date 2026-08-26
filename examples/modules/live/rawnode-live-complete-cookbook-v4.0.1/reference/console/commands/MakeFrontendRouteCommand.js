'use strict';

import { defineFrontendCommand } from '../generation/frontend/FrontendCommandFactory.js';

export default defineFrontendCommand({
  name: "make:frontend-route",
  signature: "make:frontend-route {name} {--dry-run} {--force}",
  description: "Generate a frontend route module.",
  operation: "generate",
  artifact: "route",
  aliases: Object.freeze([]),
});
