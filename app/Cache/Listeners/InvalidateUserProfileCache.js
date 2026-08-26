'use strict';

export default class InvalidateUserProfileCache {
  static dependencies = ['app'];
  constructor(app) { this.app = app; }
  async handle(event) {
    return await this.app.resolve('cache.studio.registry')
      .require('user-profile', 'observer')
      .target.handle({ app: this.app, event });
  }
}
