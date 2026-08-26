'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import PlainTextEditor from '../../app/Editors/Definitions/PlainTextEditor.js';
test('PlainTextEditor definition contract', () => { const value = new PlainTextEditor().describe(); assert.equal(value.id, 'plain-text'); assert.equal(value.mode, 'plain-text'); });
