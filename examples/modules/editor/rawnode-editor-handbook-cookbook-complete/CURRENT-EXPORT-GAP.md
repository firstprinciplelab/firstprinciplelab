# Current Enterprise and Studio export gap

The latest framework `package.json` publicly exposes `rawnode/editor`, `rawnode/editor/client`, `rawnode/editor/testing`, and `rawnode/editor/config`. It does not publish the existing Enterprise server tree or Enterprise/Studio browser trees.

The example suite therefore uses one isolated current-source bridge under `examples/editor/_support/` and one application bridge under `enterprise-studio/app/Editor/EnterpriseSource.js`. Those bridges are explicit integration debt, not preferred public APIs.

## Proposed additive package exports

**File**: `package.json`

**Anchor**: Locate this exact block:

```json
"./editor/config": {
  "types": "./src/editor/types/editor/config.d.ts",
  "import": "./src/editor/config/editor.js"
},
"./editor/*": {
  "import": "./src/editor/src/editor/*"
}
```

**Action**: Replace it with:

**Payload**:

```json
"./editor/config": {
  "types": "./src/editor/types/editor/config.d.ts",
  "import": "./src/editor/config/editor.js"
},
"./editor/enterprise": {
  "import": "./src/editor/enterprise/index.js"
},
"./editor/enterprise/testing": {
  "import": "./src/editor/enterprise/testing/index.js"
},
"./editor/transport": {
  "import": "./src/editor/resources/assets/js/editor/enterprise/index.js"
},
"./editor/studio": {
  "import": "./src/editor/resources/assets/js/editor/studio/index.js"
},
"./editor/studio/app": {
  "import": "./src/editor/resources/assets/js/editor/studio/app.js"
},
"./editor/*": {
  "import": "./src/editor/src/editor/*"
}
```

This patch is additive. Type conditions should be added only after matching declaration files are shipped and tested.
