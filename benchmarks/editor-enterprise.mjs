import { performance, monitorEventLoopDelay } from 'node:perf_hooks';
import { createDocument, findBlock, insertBlock } from '../src/editor/enterprise/model/DocumentTree.js';
import { ExtensionRegistry } from '../src/editor/enterprise/extensions/ExtensionRegistry.js';
import { rebaseOperations } from '../src/editor/enterprise/collaboration/RebaseEngine.js';
import { EditorTransaction } from '../src/editor/enterprise/model/EditorTransaction.js';

const results={runtime:process.version,platform:process.platform,arch:process.arch,timestamp:new Date().toISOString(),benchmarks:[]};
function bench(name,iterations,fn){for(let i=0;i<Math.min(100,iterations);i++)fn(i);const start=performance.now();for(let i=0;i<iterations;i++)fn(i);const duration=performance.now()-start;results.benchmarks.push({name,iterations,durationMs:Number(duration.toFixed(3)),operationsPerSecond:Number((iterations/(duration/1000)).toFixed(1))});}
const blocks=Array.from({length:10_000},(_,i)=>({id:`block-${i}`,type:'paragraph',text:`Block ${i}`}));const document=createDocument({id:'benchmark',blocks});
bench('findBlock/10k-flat',2_000,(i)=>findBlock(document,`block-${i%10_000}`));
bench('immutable-root-insert/10k-flat',500,(i)=>insertBlock(document,{index:i%10_000,block:{id:`insert-${i}`,type:'paragraph',text:'x'}}));
const tx=new EditorTransaction({id:'benchmark-tx',operations:[{type:'text.replace',blockId:'block-5000',from:0,to:5,text:'Updated'}]});bench('transaction-apply/10k-flat',500,()=>tx.apply(document));
bench('rebase/100x100',1_000,(seed)=>{const local=Array.from({length:100},(_,i)=>({type:'block.insert',opId:`l-${seed}-${i}`,parentId:null,index:i,block:{id:`l-${i}`,type:'paragraph'}}));const remote=Array.from({length:100},(_,i)=>({type:'block.insert',opId:`r-${seed}-${i}`,parentId:null,index:i,block:{id:`r-${i}`,type:'paragraph'}}));rebaseOperations(local,remote);});
bench('extension-compile/100',100,(seed)=>{const registry=new ExtensionRegistry();for(let i=0;i<100;i++)registry.register({name:`bench${seed}.${i}`,priority:i,nodes:[{name:`node${seed}_${i}`} ]});registry.compile();});
const delay=monitorEventLoopDelay({resolution:10});delay.enable();await new Promise((resolve)=>setTimeout(resolve,60));delay.disable();results.eventLoop={meanMilliseconds:Number((delay.mean/1e6).toFixed(3)),maxMilliseconds:Number((delay.max/1e6).toFixed(3))};
console.log(JSON.stringify(results,null,2));
