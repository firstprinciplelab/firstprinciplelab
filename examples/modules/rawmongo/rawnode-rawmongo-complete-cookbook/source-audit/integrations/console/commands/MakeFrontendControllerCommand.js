'use strict';

import { defineFrontendCommand } from '../generation/frontend/FrontendCommandFactory.js';

export default defineFrontendCommand({
  name: "make:frontend-controller",
  signature: "make:frontend-controller {name} {--dry-run} {--force}",
  description: "Generate a frontend MVC controller.",
  operation: "generate",
  artifact: "controller",
  aliases: Object.freeze([]),
});
