'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import DataStudioUserDataDefinition from '#app/Data/Definitions/DataStudioUserDataDefinition.js';
test('DataStudioUser definition is tenant scoped', () => { const definition = DataStudioUserDataDefinition.describe(); assert.equal(definition.tenancy.required, true); assert.equal(definition.collection, 'data_studio_users'); });
