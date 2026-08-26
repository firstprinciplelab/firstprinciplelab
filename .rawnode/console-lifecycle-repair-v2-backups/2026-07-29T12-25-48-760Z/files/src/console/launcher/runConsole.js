'use strict';

import { ConsoleLauncher } from './ConsoleLauncher.js';

export async function runConsole(options = {}) {
  const launcher = options.launcher || new ConsoleLauncher(options);
  return await launcher.run(options.argv || process.argv, options);
}

export default runConsole;
