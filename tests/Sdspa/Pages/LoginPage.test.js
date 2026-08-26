'use strict';
import test from 'node:test'; import assert from 'node:assert/strict'; import LoginPage from '../../../app/Sdspa/Pages/LoginPage.js';
test('LoginPage compiles as an SDSPA page contract', () => { const page = new LoginPage(); assert.equal(page.kind, 'page'); assert.ok(page.id); assert.ok(page.view); assert.ok(page.layout); assert.equal(page.security.sameOrigin, true); });
