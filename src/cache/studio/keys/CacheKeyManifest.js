'use strict';

export class CacheKeyManifest {
  build(definitions = []) {
    return Object.freeze(
      definitions
        .filter((entry) => (entry.definition || entry).kind === 'cache')
        .map((entry) => {
          const value = entry.definition || entry;
          return Object.freeze({
            id: value.id,
            store: value.store,
            scope: value.scope,
            namespace: value.namespace,
            template: value.keyTemplate,
            tags: value.tags,
          });
        }),
    );
  }
}

export default CacheKeyManifest;
