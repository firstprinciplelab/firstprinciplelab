# RawNode Framework Integration

Install the complete upgraded validator directory at `src/validator/`. Keep its nested `package.json`; it provides the CommonJS boundary for the preserved implementation while `index.mjs` provides the framework-facing ESM surface.

## 1. Route the framework import alias to ESM

**File**: package.json  
**Anchor**: Locate this exact block:

```json
"#validator": "./src/validator/index.js",
"#validator/*": "./src/validator/*",
```

**Action**: Replace it with:

**Payload**:

```json
"#validator": "./src/validator/index.mjs",
"#validator/*": "./src/validator/*",
```

## 2. Export the enterprise provider from the validator module

**File**: src/validator/index.mjs  
**Anchor**: Locate this exact block:

```js
export const ValidatorServiceProvider = api.ValidatorServiceProvider;
```

**Action**: Insert after it:

**Payload**:

```js
export const ValidatorDoctorCommand = api.ValidatorDoctorCommand;
export const ValidatorRulesCommand = api.ValidatorRulesCommand;
export const ValidatorExplainCommand = api.ValidatorExplainCommand;
export const ValidatorBenchCommand = api.ValidatorBenchCommand;
```

The distributed `index.mjs` already contains this payload; this step is a verification anchor for integration reviews.

## 3. Register the provider

**File**: src/foundation/providers/index.js  
**Anchor**: Locate the block that exports the framework service providers, including the existing validator provider export.

```js
export * from './ValidatorServiceProvider.js';
```

**Action**: Replace it with:

**Payload**:

```js
export {
  ValidatorServiceProvider,
  ValidatorDoctorCommand,
  ValidatorRulesCommand,
  ValidatorExplainCommand,
  ValidatorBenchCommand,
} from '#validator';
```

Use this replacement only when the framework currently maintains a second validator provider. It makes the module's provider authoritative and avoids duplicate bindings.

## 4. Add validator configuration

**File**: config/validator.js  
**Anchor**: Locate this exact block:

```js
export default {
```

**Action**: Replace the complete existing validator config export with:

**Payload**:

```js
import config from '../src/validator/config/validator.mjs';

export default config;
```

## 5. Use the request middleware

**File**: app/Http/Kernel.js  
**Anchor**: Locate the middleware-alias object containing the existing authentication alias.

```js
'auth': AuthMiddleware,
```

**Action**: Insert after it:

**Payload**:

```js
'validate': (schema, options = {}) => {
  const manager = app.resolve('validator.manager');
  return createValidationMiddleware(schema, { manager, ...options });
},
```

Also import `createValidationMiddleware` from `#validator` in the same file using the project's existing import grouping convention.

## 6. Verify integration

```bash
node src/validator/bin/index.js doctor --json
node src/validator/bin/index.js rules --json
node --test src/validator/tests/**/*.test.js
```

The provider binds `validator`, `validator.schema`, `validator.primitive`, `validator.manager`, `validator.registry`, `validator.compiler`, `validator.metrics`, `validator.messages`, `validator.health`, `validator.email`, and validator console commands. It freezes the registry during production boot and closes manager/email resources during teardown.
