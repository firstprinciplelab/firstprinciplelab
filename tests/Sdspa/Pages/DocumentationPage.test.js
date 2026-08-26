'use strict';
import test from 'node:test'; import assert from 'node:assert/strict'; import DocumentationPage from '../../../app/Sdspa/Pages/DocumentationPage.js';
test('DocumentationPage compiles as an SDSPA page contract', () => { const page = new DocumentationPage(); assert.equal(page.kind, 'page'); assert.ok(page.id); assert.ok(page.view); assert.ok(page.layout); assert.equal(page.security.sameOrigin, true); });
