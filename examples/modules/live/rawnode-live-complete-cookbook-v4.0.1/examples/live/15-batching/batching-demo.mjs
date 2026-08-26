'use strict';
import { LiveRequestBundler } from '#rawnode-live/browser';
const sent=[];
const bundler=new LiveRequestBundler({supportsBatch:()=>true,sendBatch:async({batchId,operations})=>{sent.push({batchId,operations});return operations.map(op=>({operationId:op.operationId,status:'acknowledged'}));},maxActions:8,maxBytes:4096});
const first=bundler.enqueue({componentId:'c1',action:'search',params:['a']},{mode:'latest-only'});
const second=bundler.enqueue({componentId:'c1',action:'search',params:['ab']},{mode:'latest-only'});
const third=bundler.enqueue({componentId:'c2',action:'refresh',params:[]},{mode:'serial'});
await bundler.flush(); process.stdout.write(`${JSON.stringify({results:await Promise.all([first,second,third]),sent},null,2)}
`); bundler.close();
