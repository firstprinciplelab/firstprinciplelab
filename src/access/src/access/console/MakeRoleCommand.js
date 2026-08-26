'use strict';

export class MakeRoleCommand {
  constructor(app) { this.app = app; this.signature = 'access:role'; this.description = 'Create an Access role. Usage: access:role admin --guard=web'; }
  async handle(nameOrOptions = {}, maybeOptions = {}) {
    const name = typeof nameOrOptions === 'string' ? nameOrOptions : (nameOrOptions.name || nameOrOptions.role);
    const options = typeof nameOrOptions === 'string' ? maybeOptions : nameOrOptions;
    if (!name) throw new Error('Role name is required.');
    const role = await this.app.resolve('access.roles').create({ name, guard: options.guard, tenantId: options.tenant, teamId: options.team, description: options.description, system: options.system === true });
    console.log(JSON.stringify(role, null, 2));
    return 0;
  }
}

export default MakeRoleCommand;
