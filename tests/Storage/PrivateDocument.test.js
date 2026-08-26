'use strict';
import test from 'node:test'; import assert from 'node:assert/strict'; import PrivateDocument from '../../app/Storage/Assets/Documents/PrivateDocument.js';
test('PrivateDocument is private and integrity protected', () => { const definition = new PrivateDocument({ tenantId: 't', ownerId: 'u', filename: 'report.pdf' }).describe(); assert.equal(definition.visibility, 'private'); assert.equal(definition.policy.requireIntegrity, true); });
