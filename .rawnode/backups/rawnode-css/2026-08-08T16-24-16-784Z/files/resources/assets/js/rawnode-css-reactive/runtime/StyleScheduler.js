'use strict';
const G=typeof globalThis!=='undefined'?globalThis:window;const queue=new Map();let pending=false;let mode='raf';
function flush(){pending=false;const jobs=[...queue.values()];queue.clear();for(const job of jobs){try{job();}catch(error){queueMicrotask(()=>{throw error;});}}}
function request(){if(pending)return;pending=true;if(mode==='raf'&&typeof G.requestAnimationFrame==='function')G.requestAnimationFrame(flush);else if(mode==='idle'&&typeof G.requestIdleCallback==='function')G.requestIdleCallback(flush,{timeout:100});else queueMicrotask(flush);}
export function scheduleStyleWrite(key,job){queue.set(String(key),job);request();}
export function setStyleScheduler(value){mode=['microtask','raf','idle'].includes(value)?value:'raf';return mode;}
export function flushStyleWrites(){if(queue.size)flush();}
export function styleSchedulerSnapshot(){return Object.freeze({mode,pending,queued:queue.size});}
export default {scheduleStyleWrite,setStyleScheduler,flushStyleWrites,styleSchedulerSnapshot};
