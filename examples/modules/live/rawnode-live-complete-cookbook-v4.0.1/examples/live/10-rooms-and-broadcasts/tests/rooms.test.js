'use strict';
import test from 'node:test'; import assert from 'node:assert/strict';
import { LiveRoomPolicy } from '#live';
const connection={ rooms:new Set(), id(){return 'room-test';}, join(room){this.rooms.add(room);}, leave(room){this.rooms.delete(room);} };
test('room policy authorizes public and server-derived tenant rooms and denies invalid scope', async()=>{ const policy=new LiveRoomPolicy({defaultAllow:false}); policy.allow('public.**'); policy.allow('tenant.{tenantId}.**', ({ params, identity }) => params.tenantId === identity?.tenantId); assert.equal((await policy.join(connection,'public.chat',{})).ok,true); assert.equal((await policy.authorize('tenant.t1.incidents',{identity:{tenantId:'t1'}})).ok,true); assert.equal((await policy.authorize('tenant.t2.incidents',{identity:{tenantId:'t1'}})).ok,false); });
