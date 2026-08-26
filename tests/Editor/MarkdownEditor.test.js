'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import MarkdownEditor from '../../app/Editors/Definitions/MarkdownEditor.js';
test('MarkdownEditor definition contract', () => { const value = new MarkdownEditor().describe(); assert.equal(value.id, 'markdown'); assert.equal(value.mode, 'markdown'); });
