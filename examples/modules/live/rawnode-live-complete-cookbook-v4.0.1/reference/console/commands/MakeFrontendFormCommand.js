'use strict';

import { defineFrontendCommand } from '../generation/frontend/FrontendCommandFactory.js';

export default defineFrontendCommand({
  name: "make:frontend-form",
  signature: "make:frontend-form {name} {--dry-run} {--force}",
  description: "Generate a frontend form object.",
  operation: "generate",
  artifact: "form",
  aliases: Object.freeze([]),
});
