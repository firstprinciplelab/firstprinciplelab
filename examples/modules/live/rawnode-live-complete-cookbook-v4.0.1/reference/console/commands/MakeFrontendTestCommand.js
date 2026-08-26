'use strict';

import { defineFrontendCommand } from '../generation/frontend/FrontendCommandFactory.js';

export default defineFrontendCommand({
  name: "make:frontend-test",
  signature: "make:frontend-test {name} {--dry-run} {--force}",
  description: "Generate a node:test frontend contract.",
  operation: "generate",
  artifact: "test",
  aliases: Object.freeze([]),
});
