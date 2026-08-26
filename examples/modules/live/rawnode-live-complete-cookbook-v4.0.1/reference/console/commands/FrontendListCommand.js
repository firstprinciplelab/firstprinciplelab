'use strict';

import { defineFrontendCommand } from '../generation/frontend/FrontendCommandFactory.js';

export default defineFrontendCommand({
  name: "frontend:list",
  signature: "frontend:list",
  description: "List supported frontend artifacts and generators.",
  operation: "list",
  artifact: null,
  aliases: Object.freeze(["frontend:components"]),
});
