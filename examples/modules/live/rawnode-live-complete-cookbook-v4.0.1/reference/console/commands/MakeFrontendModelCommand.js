'use strict';

import { defineFrontendCommand } from '../generation/frontend/FrontendCommandFactory.js';

export default defineFrontendCommand({
  name: "make:frontend-model",
  signature: "make:frontend-model {name} {--dry-run} {--force}",
  description: "Generate a frontend ActiveRecord model.",
  operation: "generate",
  artifact: "model",
  aliases: Object.freeze([]),
});
