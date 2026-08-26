'use strict';

import { defineFrontendCommand } from '../generation/frontend/FrontendCommandFactory.js';

export default defineFrontendCommand({
  name: "make:frontend-feature",
  signature: "make:frontend-feature {name} {--dry-run} {--force}",
  description: "Generate a vertical frontend feature slice.",
  operation: "feature",
  artifact: null,
  aliases: Object.freeze(["make:frontend-slice"]),
});
