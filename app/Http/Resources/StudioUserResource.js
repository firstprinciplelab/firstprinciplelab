'use strict';
import { HttpResourceDefinition } from '#http/studio/index.js';
export default class StudioUserResource extends HttpResourceDefinition {
  static id = 'studio.user.resource';
  static transform(user) {
    return Object.freeze({
      id: user?.id || null,
      name: user?.name || null,
      email: user?.email || null,
      createdAt: user?.createdAt || user?.created_at || null,
    });
  }
}
