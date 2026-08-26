'use strict';

import { defineFrontendCommand } from '../generation/frontend/FrontendCommandFactory.js';

export default defineFrontendCommand({
  name: "frontend:doctor",
  signature: "frontend:doctor {--root=}",
  description: "Diagnose the frontend runtime, aliases, commands and architecture.",
  operation: "doctor",
  artifact: null,
  aliases: Object.freeze([]),
});
