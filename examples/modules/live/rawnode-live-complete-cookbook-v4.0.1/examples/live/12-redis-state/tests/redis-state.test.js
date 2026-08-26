'use strict';
import test from 'node:test'; import assert from 'node:assert/strict';
import { RedisLiveStateStore } from '#live'; import FakeRedis from '../FakeRedis.js';
test('Redis state store roundtrips state and revisions through sendCommand', async()=>{ const redis=new FakeRedis(); const store=new RedisLiveStateStore(redis,{prefix:'test:live:',maxHistory:2,lockTtlMs:500,lockWaitMs:50}); const one=await store.put('counter',{count:1}); assert.equal(one.rev,1); const got=await store.get('counter'); assert.equal(got.state.count,1); const two=await store.compareAndSwap('counter',{count:2},{expectedRev:1}); assert.equal(two.rev,2); assert.equal(await store.destroy('counter'),true); await store.close(); });
