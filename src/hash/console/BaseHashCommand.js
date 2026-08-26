'use strict';

export class BaseHashCommand {
  constructor(appOrManager = null) {
    this.app = appOrManager?.resolve ? appOrManager : null;
    this.manager = this.app ? null : appOrManager;
  }

  resolveManager() {
    const manager = this.manager || this.app?.resolve?.('hash.manager') || this.app?.resolve?.('hash');
    if (!manager) throw new Error('hash.manager is not available');
    return manager;
  }

  write(value, options = {}) {
    const output = options.json === true || options['--json'] === true
      ? JSON.stringify(value, null, 2)
      : format(value);
    const writer = safeResolve(this.app, 'console.output');
    if (writer?.write) writer.write(`${output}\n`);
    else process.stdout.write(`${output}\n`);
    return value;
  }
}

function safeResolve(app, key) { try { return app?.resolve?.(key); } catch { return null; } }
function format(value) { return typeof value === 'string' ? value : JSON.stringify(value, null, 2); }
export default BaseHashCommand;
