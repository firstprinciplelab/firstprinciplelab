const test=require('node:test');const assert=require('node:assert');const {create}=require('../src/index.js');test('provider interface',async()=>{const p=create({dryRun:true});assert.ok(p.send && p.verify && p.health);const r=await p.send({});assert.ok(r.ok);});

