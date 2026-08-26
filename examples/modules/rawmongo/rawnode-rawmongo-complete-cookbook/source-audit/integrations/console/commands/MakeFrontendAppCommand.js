'use strict';

import { defineFrontendCommand } from '../generation/frontend/FrontendCommandFactory.js';

export default defineFrontendCommand({
  name: "make:frontend-app",
  signature: "make:frontend-app {name?} {--path=/app} {--dry-run} {--force}",
  description: "Scaffold a complete RawNode frontend application.",
  operation: "install",
  artifact: null,
  aliases: Object.freeze([]),
});
