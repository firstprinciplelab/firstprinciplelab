#!/usr/bin/env node
'use strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
const root=path.resolve(new URL('..',import.meta.url).pathname);
const handbook=await readFile(path.join(root,'docs/HANDBOOK.md'),'utf8');
const expected=[
'Source Audit and Canonical Runtime Map','Server, Protocol, Browser, Page, and Enterprise Boundaries','Verified Public API, Imports, Globals, and Bindings','Environment and Dotenv Layering','Installation and Asset Publication','60-Second Counter Quick Start','Component Registration, Rendering, and Lifecycle','Actions, Authorization, Middleware, and Validation','Directives, Modifiers, Polling, and Intersection','Forms and Browser Form State','Rooms, Signals, Broadcasts, and Presence','State Persistence and Redis','Protocol, Delivery States, Scheduling, and Idempotency','Browser Control Plane and Canonical Transport','Batching, Streaming, Optimistic, Offline, and Multi-Tab','Uploads and RawNode FS Integration','DOM Ownership, Patching, Transitions, and Reactive Integration','Full-Page Live and SDSPA Integration','Auth, Access, Session, and Multi-Tenancy','Cluster and Multi-Node Deployment','Events, Metrics, Health, Internal Routes, and Diagnostics','Console Commands','Testing and Real-Browser Validation','Complete RawNode Live Workshop','Complete Enterprise Operations Workspace','Production Deployment Guide','API-to-Example Index','Validation Status and External Requirements','Final Usage Checklist'];
const missing=expected.filter((title,index)=>!handbook.includes(`## ${index+1}. ${title}`));
const examplesRoot=path.join(root,'examples/live');
const directories=(await readdir(examplesRoot,{withFileTypes:true})).filter((entry)=>entry.isDirectory());
const requiredSections=['## Purpose','## Level','## Runtime','## Prerequisites','## Directory Structure','## Complete Files','## Run Commands','## Expected Result','## Execution Flow','## Failure Behavior','## Cleanup','## Production Notes','## Verification','## Validation Status'];
const readmeFailures=[];
for(const directory of directories){const file=path.join(examplesRoot,directory.name,'README.md');let text='';try{text=await readFile(file,'utf8');}catch(error){readmeFailures.push({directory:directory.name,error:'README missing'});continue;}const sections=requiredSections.filter((section)=>!text.includes(section));if(sections.length)readmeFailures.push({directory:directory.name,missing:sections});}
const forbidden=[];
const selfPath = new URL(import.meta.url).pathname;
async function scan(directory){for(const entry of await readdir(directory,{withFileTypes:true})){if(['vendor','reference','.git'].includes(entry.name))continue;const absolute=path.join(directory,entry.name);if(entry.isDirectory())await scan(absolute);else if(entry.isFile()&&/\.(?:js|mjs|rnv|md)$/.test(entry.name)){if(absolute===selfPath)continue;const text=await readFile(absolute,'utf8');for(const marker of ['omitted for brevity','add your logic here','configure this yourself'])if(text.toLowerCase().includes(marker))forbidden.push({file:path.relative(root,absolute),marker});}}}
await scan(root);
if(missing.length||readmeFailures.length||forbidden.length){process.stderr.write(JSON.stringify({ok:false,missingHandbookSections:missing,readmeFailures,forbidden},null,2)+'\n');process.exitCode=1;}else process.stdout.write(JSON.stringify({ok:true,handbookSections:expected.length,exampleReadmes:directories.length})+'\n');
