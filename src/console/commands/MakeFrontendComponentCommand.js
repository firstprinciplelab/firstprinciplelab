'use strict';

import { defineFrontendCommand } from '../generation/frontend/FrontendCommandFactory.js';

export default defineFrontendCommand({
  name: "make:frontend-component",
  signature: "make:frontend-component {name} {--style=reactive} {--dry-run} {--force}",
  description: "Generate a class-based ReactiveComponent by default.",
  operation: "generate",
  artifact: "component",
  aliases: Object.freeze([]),
});
