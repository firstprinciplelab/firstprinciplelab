'use strict';

export class MiddlewareListCommand {
  constructor(app) {
    this.app = app;
    this.signature = 'middleware:list {--group=} {--owner=} {--json}';
    this.description = 'List RawNode middleware aliases, groups, owners, parameters, and availability.';
  }

  async handle(options = {}) {
    const registry = resolve(this.app, 'middleware.registry');
    if (!registry) return [];
    const owner = option(this, options, 'owner', null);
    const group = option(this, options, 'group', null);
    if (group) {
      try {
        return registry.expandGroup(group).map((entry, index) => ({
          position: index + 1,
          group,
          middleware: entry.reference,
          owner: entry.owner,
          optional: entry.optional === true,
        }));
      } catch (error) {
        return [{ group, error: error.message, code: error.code || 'MIDDLEWARE_GROUP_ERROR' }];
      }
    }
    return registry.list({ owner });
  }
}

function option(command, options, name, fallback) {
  try {
    const value = command.option?.(name);
    if (value !== undefined && value !== null && value !== false) return value;
  } catch {}
  return options?.[name] ?? fallback;
}
function resolve(app, key) {
  try { return app?.resolve?.(key) || app?.container?.resolve?.(key) || null; }
  catch { return null; }
}

export default MiddlewareListCommand;
