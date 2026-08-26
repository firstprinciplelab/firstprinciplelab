'use strict';

export class MiddlewareGroupCommand {
  constructor(app) {
    this.app = app;
    this.signature = 'middleware:group {name} {--json}';
    this.description = 'Expand a RawNode middleware group into its effective ordered stack.';
  }
  async handle(name = null) {
    const registry = resolve(this.app, 'middleware.registry');
    const group = name || this.argument?.('name');
    if (!registry || !group) return [];
    return registry.expandGroup(group).map((entry, index) => ({
      position: index + 1,
      group,
      middleware: entry.reference,
      owner: entry.owner,
      optional: entry.optional === true,
    }));
  }
}
function resolve(app, key) { try { return app?.resolve?.(key) || app?.container?.resolve?.(key) || null; } catch { return null; } }
export default MiddlewareGroupCommand;
