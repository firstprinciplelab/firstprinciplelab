'use strict';

import { defineFrontendCommand } from '../generation/frontend/FrontendCommandFactory.js';

export default defineFrontendCommand({
  name: "make:frontend-realtime-component",
  signature: "make:frontend-realtime-component {name} {--realtime=live|ws} {--dry-run} {--force}",
  description: "Generate a standalone browser-owned realtime component.",
  operation: "generate",
  artifact: "realtime-component",
  aliases: Object.freeze([]),
});
