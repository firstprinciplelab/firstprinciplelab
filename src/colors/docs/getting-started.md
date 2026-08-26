# Getting started

Import the callable default export and use it exactly like a fluent color function:

```js
import Colors from 'rawnode-colors';

process.stdout.write(Colors.bold.cyan('RawNode ready') + '\n');
```

Use `Colors.create()` for isolated state, `Colors.for(stream)` for stream-scoped capabilities, and `Colors.withLevel(level)` for deterministic output in tests and exports. Dispose instances that own plugins, data sources, or terminal sessions.
