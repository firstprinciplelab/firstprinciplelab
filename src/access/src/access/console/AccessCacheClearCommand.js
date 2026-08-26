'use strict';

export class AccessCacheClearCommand {
  constructor(app) { this.app = app; this.signature = 'access:cache-clear'; this.description = 'Clear RawNode Access permission cache.'; }
  async handle() {
    await this.app.resolve('access.cache').clear();
    console.log(JSON.stringify({ ok: true, cleared: true }, null, 2));
    return 0;
  }
}

export default AccessCacheClearCommand;
