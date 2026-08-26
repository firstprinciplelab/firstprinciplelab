'use strict';
import { deepFreeze } from '../support/index.js';
export class CacheStoryDefinition {
  static id = null;
  static version = '1.0.0';
  static subject = null;
  static story = 'default';
  static value = Object.freeze({});
  static describe() {
    const id = String(this.id || `${this.subject || this.name}:${this.story || 'default'}`).trim();
    return deepFreeze({ kind: 'story', id, version: String(this.version || '1.0.0'), subject: this.subject || null, story: String(this.story || 'default'), value: this.value });
  }
}
export default CacheStoryDefinition;
