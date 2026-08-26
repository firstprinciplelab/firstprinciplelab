'use strict';

import { defineFrontendCommand } from '../generation/frontend/FrontendCommandFactory.js';

export default defineFrontendCommand({
  name: "make:frontend-transport",
  signature: "make:frontend-transport {name} {--dry-run} {--force}",
  description: "Generate a transport abstraction.",
  operation: "generate",
  artifact: "transport",
  aliases: Object.freeze([]),
});
