'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import ArticleEditor from '../../app/Editors/Definitions/ArticleEditor.js';
test('ArticleEditor definition contract', () => { const value = new ArticleEditor().describe(); assert.equal(value.id, 'article'); assert.equal(value.mode, 'block'); });
