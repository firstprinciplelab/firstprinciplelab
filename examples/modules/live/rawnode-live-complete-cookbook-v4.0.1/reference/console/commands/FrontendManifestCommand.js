'use strict';

import { defineFrontendCommand } from '../generation/frontend/FrontendCommandFactory.js';

export default defineFrontendCommand({
  name: "frontend:manifest",
  signature: "frontend:manifest {--max-files=} {--max-bytes=}",
  description: "Build the deterministic frontend manifest.",
  operation: "manifest",
  artifact: null,
  aliases: Object.freeze([]),
});
