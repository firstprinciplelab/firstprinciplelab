# RawNode FS (RNFS)

> **3.0.1 portability correction:** the release has no case-only duplicate filenames and is safe to extract on default macOS, Windows, and Linux filesystems.

RawNode FS is a zero-dependency, ESM-native, stream-first storage execution platform built from Node.js core primitives. It preserves the original RNFS direct API while adding explicit driver capabilities, immutable operation contexts, cancellation and deadlines, bounded admission control, partial-commit reporting, reconciliation records, hardened path/network/XML boundaries, bounded metadata, and production diagnostics.

## Quick start

```js
import { createRNFS } from 'rawnode-fs';

const storage = createRNFS({
  mounts: {
    local: { driver: 'local', root: './storage/app' },
  },
  audit: { enabled: false },
});

await storage.write('local://local/hello.txt', 'Hello RawNode');
const stream = await storage.read('local://local/hello.txt');
stream.pipe(process.stdout);
await storage.close();
```

Buffered convenience methods are intentionally bounded:

```js
const text = await storage.getText('local://local/hello.txt', {
  maxBytes: 64 * 1024,
});
```

## Framework integration

The canonical provider lives at `src/fs/RNFSServiceProvider.js`. Foundation provider entrypoints are thin re-exports, so all aliases resolve one engine and one Laravel-like storage manager:

```js
app.fs();
app.storage();
app.disk('private');
```

Container aliases include `fs`, `rnfs`, `RNFS`, `filesystem`, `FileSystem`, `storage`, `Storage`, `files`, and `Files`.

## Portable package paths

RNFS ships one physical HTTP read-only driver file: `HttpReadonlyDriver.js`. The public symbols `HttpReadonlyDriver` and `HttpReadOnlyDriver`, plus both package subpath spellings, resolve to that implementation. This prevents case-only extraction collisions on default macOS and Windows filesystems.

## Verification

```bash
npm run check
npm test
npm run check:types
npm run bench -- --memory=200 --local=50 --samples=3 --bytes=1024
```

See `docs/RNFS_ENTERPRISE_AUDIT.md` for the source audit, architecture decisions, completed implementation scope, residual risks, and acceptance checklist.
