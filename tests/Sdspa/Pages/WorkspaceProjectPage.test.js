'use strict';
import test from 'node:test'; import assert from 'node:assert/strict'; import WorkspaceProjectPage from '../../../app/Sdspa/Pages/WorkspaceProjectPage.js';
test('WorkspaceProjectPage compiles as an SDSPA page contract', () => { const page = new WorkspaceProjectPage(); assert.equal(page.kind, 'page'); assert.ok(page.id); assert.ok(page.view); assert.ok(page.layout); assert.equal(page.security.sameOrigin, true); });
