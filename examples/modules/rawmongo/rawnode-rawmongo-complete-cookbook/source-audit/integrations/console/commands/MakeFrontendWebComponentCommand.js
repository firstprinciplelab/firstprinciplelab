'use strict';

import { defineFrontendCommand } from '../generation/frontend/FrontendCommandFactory.js';

export default defineFrontendCommand({
  name: "make:frontend-web-component",
  signature: "make:frontend-web-component {name} {--dry-run} {--force}",
  description: "Generate a standards-based Web Component adapter.",
  operation: "generate",
  artifact: "web-component",
  aliases: Object.freeze([]),
});
