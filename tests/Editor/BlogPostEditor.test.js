'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import BlogPostEditor from '../../app/Editors/Definitions/BlogPostEditor.js';
test('BlogPostEditor definition contract', () => { const value = new BlogPostEditor().describe(); assert.equal(value.id, 'blog-post'); assert.equal(value.mode, 'block'); });
