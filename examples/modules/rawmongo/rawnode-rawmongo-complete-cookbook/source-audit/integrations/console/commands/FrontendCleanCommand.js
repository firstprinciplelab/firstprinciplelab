'use strict';

import { defineFrontendCommand } from '../generation/frontend/FrontendCommandFactory.js';

export default defineFrontendCommand({
  name: "frontend:clean",
  signature: "frontend:clean",
  description: "Remove generated frontend cache and manifest state.",
  operation: "clean",
  artifact: null,
  aliases: Object.freeze([]),
});
