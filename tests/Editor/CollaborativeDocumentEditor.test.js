'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import CollaborativeDocumentEditor from '../../app/Editors/Definitions/CollaborativeDocumentEditor.js';
test('CollaborativeDocumentEditor definition contract', () => { const value = new CollaborativeDocumentEditor().describe(); assert.equal(value.id, 'collaborative-document'); assert.equal(value.mode, 'collaborative'); });
