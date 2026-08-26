'use strict';

import { deepFreeze } from '../support/index.js';

export class CacheObserverDefinition {
  static id = null;
  static version = '1.0.0';
  static events = Object.freeze([]);
  static caches = Object.freeze([]);
  static definitions = Object.freeze([]);
  static afterCommit = true;
  static postCommit = true;

  static describe() {
    const id = String(this.id || this.name || '').trim();
    if (!id) throw new TypeError('CacheObserverDefinition requires an id.');
    const caches = [
      ...(this.caches || []),
      ...(this.definitions || []),
    ];
    const afterCommit = this.afterCommit !== false
      && this.postCommit !== false;
    return deepFreeze({
      kind: 'observer',
      id,
      version: String(this.version || '1.0.0'),
      events: [...new Set(this.events || [])],
      caches: [...new Set(caches)],
      definitions: [...new Set(caches)],
      afterCommit,
      postCommit: afterCommit,
    });
  }

  static async handle() {
    throw new Error(`${this.name}.handle() must be implemented.`);
  }
}

export default CacheObserverDefinition;
