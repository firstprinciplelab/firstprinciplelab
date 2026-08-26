'use strict';

import { defineFrontendCommand } from '../generation/frontend/FrontendCommandFactory.js';

export default defineFrontendCommand({
  name: "make:frontend-middleware",
  signature: "make:frontend-middleware {name} {--dry-run} {--force}",
  description: "Generate abort-aware router middleware.",
  operation: "generate",
  artifact: "middleware",
  aliases: Object.freeze([]),
});
