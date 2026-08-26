# Release validation

A RawNode Colors release candidate must pass the following gates.

```bash
npm run check
npm test
tsc -p tsconfig.types.json
node bin/index.js doctor --imports --syntax --json
npm run benchmark
npm pack --dry-run --json --ignore-scripts
```

The produced tarball must then be installed into a clean temporary ESM project.
That project imports every package subpath, executes the CLI, renders at levels
`0`–`3`, creates and disposes a terminal session, and confirms the dependency
set is empty.

Release evidence should record:

- Node and platform versions
- JavaScript file count and syntax failures
- unresolved relative imports
- public entry-point import results
- automated test totals
- strict declaration-check result
- v1 manifest count and differences
- tarball size, file count, SHA-256, and npm integrity
- benchmark results, clearly labeled machine-specific

The validation report belongs with the release artifact so claims remain
auditable.
