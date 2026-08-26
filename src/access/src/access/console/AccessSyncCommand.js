'use strict';

export class AccessSyncCommand {
  constructor(app) { this.app = app; this.signature = 'access:sync'; this.description = 'Sync RawNode Access default roles and permissions from config.'; }
  async handle() {
    const result = await this.app.resolve('access').syncDefaults();
    console.log(JSON.stringify(result, null, 2));
    return result.ok ? 0 : 1;
  }
}

export default AccessSyncCommand;
