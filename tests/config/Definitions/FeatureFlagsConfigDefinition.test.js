'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import FeatureFlagsConfigDefinition from '../../../app/Config/Definitions/FeatureFlagsConfigDefinition.js';
test('feature flags contract is complete',()=>{const value=FeatureFlagsConfigDefinition.describe();assert.equal(value.coverage,'complete');assert.equal(value.values.newCheckout.lifecycle,'reloadable');});
