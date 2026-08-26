'use strict';

import { defineFrontendCommand } from '../generation/frontend/FrontendCommandFactory.js';

export default defineFrontendCommand({
  name: "frontend:optimize",
  signature: "frontend:optimize",
  description: "Generate optimized deterministic frontend metadata.",
  operation: "optimize",
  artifact: null,
  aliases: Object.freeze([]),
});
