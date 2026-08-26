'use strict';

import { defineFrontendCommand } from '../generation/frontend/FrontendCommandFactory.js';

export default defineFrontendCommand({
  name: "make:frontend-create-component",
  signature: "make:frontend-create-component {name} {--dry-run} {--force}",
  description: "Generate a createComponent() definition.",
  operation: "generate",
  artifact: "create-component",
  aliases: Object.freeze([]),
});
