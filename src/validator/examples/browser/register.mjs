import { BrowserValidationRuntime } from '../../src/runtime/browser/index.mjs';

const runtime = new BrowserValidationRuntime({
  mode: 'hybrid',
  endpoint: '/__rawnode/validator/validate',
});

runtime.registerManifest(globalThis.__REGISTER_VALIDATOR_MANIFEST__);
await runtime.start(document);
