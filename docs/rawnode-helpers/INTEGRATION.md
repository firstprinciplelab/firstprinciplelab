# RawNode Framework Integration

The overlay performs additive changes only:

1. Publishes `src/helpers/**`.
2. Publishes `src/foundation/providers/HelperServiceProvider.js`.
3. Publishes `config/helpers.js`.
4. Publishes `resources/assets/js/helpers/index.js`.
5. Registers the provider immediately after `ConfigServiceProvider`.
6. Adds `app.helpers()`, `app.helper()`, and `app.usingHelpers()` convenience methods.
7. Exports the provider from Foundation.
8. Adds `#rawnode-helpers` browser import-map aliases.

Existing View helpers are not replaced. Existing application methods are preserved. Provider teardown removes bridges, runtime lookup, readiness checks, and dynamically installed methods.

## Module contributor pattern

Domain modules should keep implementation ownership and contribute ergonomic definitions:

```js
export class CacheHelperContributor extends HelperContributor {
  static owner = 'rawnode-cache';

  definitions() {
    return [
      this.define('cacheTags', (execution, ...tags) => {
        return execution.requireService('cache').tags(tags);
      }, {
        kind: 'service',
        scope: 'application',
        contextRequired: false,
        capabilities: ['cache'],
      }),
    ];
  }
}
```

The provider discovers `helper.contributor` tags after all providers register and before compilation.
