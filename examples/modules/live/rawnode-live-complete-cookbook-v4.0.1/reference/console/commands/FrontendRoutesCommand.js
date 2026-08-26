'use strict';

import { defineFrontendCommand } from '../generation/frontend/FrontendCommandFactory.js';

export default defineFrontendCommand({
  name: "frontend:routes",
  signature: "frontend:routes",
  description: "Inspect frontend route modules and manifest entries.",
  operation: "routes",
  artifact: null,
  aliases: Object.freeze([]),
});
