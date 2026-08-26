# Editor Extension Contract

An extension is a declarative object with a stable name, dependencies, optional capabilities, schema contributions, commands, keymaps, input rules, serializers, renderers, and async lifecycle hooks. Registration is mutable only before compilation.

```js
export default {
  name: 'app.acme-callout',
  version: '1.0.0',
  dependencies: ['rawnode.core'],
  nodes: [{ name: 'acmeCallout', group: 'container', children: true }],
  commands: [{
    name: 'insertAcmeCallout',
    execute({ editor }) {
      return editor.insertBlock({ type: 'acmeCallout', attrs: { tone: 'info' } });
    },
  }],
  hooks: {
    async 'transaction:before'(transaction, context) {
      await context.authorize?.('editor.acme-callout', context.actor, transaction);
      return transaction;
    },
  },
};
```

Required dependencies are topologically ordered. Cycles, missing dependencies, duplicate node/mark/command names, and post-compilation registration are rejected.
