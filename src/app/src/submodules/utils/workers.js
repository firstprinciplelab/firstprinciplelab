import { Worker, isMainThread } from "worker_threads";
import { AsyncLocalStorage } from "async_hooks";
import { parentPort, workerData } from "worker_threads";

"use strict";// moved import for { Worker, isMainThread }// moved import for { AsyncLocalStorage }

const als = new AsyncLocalStorage();

function context(){ return als.getStore() || {}; }
function withContext(val, fn){ return als.run(val || {}, fn); }

function offload(fnOrFile, data, { transferList=[] } = {}) {
  if (typeof fnOrFile === "string" && fnOrFile.endsWith(".js")) {
    return new Promise((resolve, reject) => {
      const w = new Worker(fnOrFile, { workerData: { data, ctx: context() } });
      w.once("message", resolve); w.once("error", reject); w.once("exit", (c)=> c===0 || reject(new Error("Worker exit "+c)));
    });
  }
  // Inline function using eval worker (safe here under project constraints; keep internal)
  const code = `
   // moved import for { parentPort, workerData }
    (async () => {
      const fn = (${fnOrFile.toString()});
      const res = await fn(workerData.data, workerData.ctx);
      parentPort.postMessage(res);
    })().catch(err => { throw err; });
  `;
  return new Promise((resolve, reject) => {
    const w = new Worker(code, { eval:true, workerData: { data, ctx: context() }, transferList });
    w.once("message", resolve); w.once("error", reject); w.once("exit", (c)=> c===0 || reject(new Error("Worker exit "+c)));
  });
}

export default { offload, context, withContext, als };
export  { offload, context, withContext, als };
