#!/usr/bin/env node
'use strict';
import { hostname } from 'node:os';
import { randomUUID } from 'node:crypto';
import { loadInstitutionalContext } from '../app/Identity/Runtime/contextLoader.js';
import config from '../config/institutional-onboarding.js';
import bootFirstPrincipleLabOnboarding from '../bootstrap/institutional-onboarding.js';
const context=await loadInstitutionalContext();const runtime=await bootFirstPrincipleLabOnboarding({...context,config});const owner=`${hostname()}:${process.pid}:${randomUUID()}`;let stopping=false;for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{stopping=true;});while(!stopping){const records=await runtime.outboxSource.claim({owner,limit:config.worker.batchSize,leaseMs:config.worker.leaseMs});for(const record of records){try{await runtime.outboxSource.handle(record);await runtime.outboxSource.complete(record,owner,record.fence);}catch(error){if(Number(record.attempts||0)+1>=config.worker.maxAttempts)await runtime.outboxSource.deadLetter(record,owner,record.fence,error);else await runtime.outboxSource.retry(record,owner,record.fence,error,new Date(Date.now()+Math.min(900000,1000*2**Number(record.attempts||0))).toISOString());}}if(!records.length)await new Promise((resolve)=>setTimeout(resolve,config.worker.pollMs));}
