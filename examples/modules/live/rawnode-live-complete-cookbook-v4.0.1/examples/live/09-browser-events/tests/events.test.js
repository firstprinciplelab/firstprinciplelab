'use strict';
import test from 'node:test'; import assert from 'node:assert/strict';
import Notifier from '../app/Http/Live/Notifier.js';
test('component browser events are bounded data records and drain once', async () => { const c = new Notifier({}); await c.mount(); c.notify('Saved'); assert.deepEqual(c.takeBrowserEvents(), [{ event:'notification:created', data:{ message:'Saved', count:1 } }]); assert.deepEqual(c.takeBrowserEvents(), []); });
