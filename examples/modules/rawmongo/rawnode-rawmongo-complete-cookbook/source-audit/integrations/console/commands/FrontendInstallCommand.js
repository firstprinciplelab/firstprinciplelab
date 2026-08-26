'use strict';

import { defineFrontendCommand } from '../generation/frontend/FrontendCommandFactory.js';

export default defineFrontendCommand({
  name: "frontend:install",
  signature: "frontend:install {--path=/app} {--dry-run} {--force}",
  description: "Install the production RawNode frontend architecture.",
  operation: "install",
  artifact: null,
  aliases: Object.freeze(["frontend:init"]),
});
