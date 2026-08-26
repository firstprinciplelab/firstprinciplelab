'use strict';
import { HttpStoryDefinition } from '#http/studio/index.js';
export default class StudioUserCreateStory extends HttpStoryDefinition {
  static id = 'studio.users.create.story';
  static endpoint = 'studio.users.store';
  static request = Object.freeze({ body: Object.freeze({ name: 'RawNode User', email: 'user@example.test' }) });
  static expected = Object.freeze({ status: 201 });
}
