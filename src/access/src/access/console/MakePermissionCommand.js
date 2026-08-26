'use strict';

export class MakePermissionCommand {
  constructor(app) { this.app = app; this.signature = 'access:permission'; this.description = 'Create an Access permission. Usage: access:permission posts.create --guard=web'; }
  async handle(nameOrOptions = {}, maybeOptions = {}) {
    const name = typeof nameOrOptions === 'string' ? nameOrOptions : (nameOrOptions.name || nameOrOptions.permission);
    const options = typeof nameOrOptions === 'string' ? maybeOptions : nameOrOptions;
    if (!name) throw new Error('Permission name is required.');
    const permission = await this.app.resolve('access.permissions').create({ name, guard: options.guard, tenantId: options.tenant, teamId: options.team, group: options.group, description: options.description, system: options.system === true });
    console.log(JSON.stringify(permission, null, 2));
    return 0;
  }
}

export default MakePermissionCommand;
