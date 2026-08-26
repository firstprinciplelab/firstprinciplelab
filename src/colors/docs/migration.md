# Migration guide

No migration is required for existing v1 calls.

```js
Colors.red('text');
Colors.bold.underline.blue('text');
Colors.progressBar(...);
Colors.spinner(...);
```

Adopt enterprise capabilities incrementally:

1. Create scoped instances for tests, commands, tenants, or streams.
2. Enable the `safe` profile for untrusted output.
3. Replace nested ANSI composition with `StyledText` for multi-target output.
4. Compile hot styles.
5. Move new interactive work to managed terminal components.
6. Define semantic roles and themes.
7. Register plugins against scoped runtimes and dispose them on shutdown.

Legacy methods remain available while applications migrate at their own pace.
