'use strict';

import { defineFrontendCommand } from '../generation/frontend/FrontendCommandFactory.js';

export default defineFrontendCommand({
  name: "make:frontend-functional-component",
  signature: "make:frontend-functional-component {name} {--dry-run} {--force}",
  description: "Generate a functional component() definition.",
  operation: "generate",
  artifact: "functional-component",
  aliases: Object.freeze([]),
});
