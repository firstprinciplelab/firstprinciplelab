'use strict';
import test from 'node:test'; import assert from 'node:assert/strict'; import OperationsDashboardPage from '../../../app/Sdspa/Pages/OperationsDashboardPage.js';
test('OperationsDashboardPage compiles as an SDSPA page contract', () => { const page = new OperationsDashboardPage(); assert.equal(page.kind, 'page'); assert.ok(page.id); assert.ok(page.view); assert.ok(page.layout); assert.equal(page.security.sameOrigin, true); });
