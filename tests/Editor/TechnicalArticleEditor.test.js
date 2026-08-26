'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import TechnicalArticleEditor from '../../app/Editors/Definitions/TechnicalArticleEditor.js';
test('TechnicalArticleEditor definition contract', () => { const value = new TechnicalArticleEditor().describe(); assert.equal(value.id, 'technical-article'); assert.equal(value.mode, 'block'); });
