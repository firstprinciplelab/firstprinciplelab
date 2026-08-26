'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import DocumentationEditor from '../../app/Editors/Definitions/DocumentationEditor.js';
test('DocumentationEditor definition contract', () => { const value = new DocumentationEditor().describe(); assert.equal(value.id, 'documentation'); assert.equal(value.mode, 'structured'); });
