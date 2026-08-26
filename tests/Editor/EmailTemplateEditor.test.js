'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import EmailTemplateEditor from '../../app/Editors/Definitions/EmailTemplateEditor.js';
test('EmailTemplateEditor definition contract', () => { const value = new EmailTemplateEditor().describe(); assert.equal(value.id, 'email-template'); assert.equal(value.mode, 'template'); });
