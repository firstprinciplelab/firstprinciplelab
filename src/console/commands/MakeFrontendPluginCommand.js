'use strict';

import { defineFrontendCommand } from '../generation/frontend/FrontendCommandFactory.js';

export default defineFrontendCommand({
  name: "make:frontend-plugin",
  signature: "make:frontend-plugin {name} {--dry-run} {--force}",
  description: "Generate a runtime plugin.",
  operation: "generate",
  artifact: "plugin",
  aliases: Object.freeze([]),
});
