'use strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { resolveInside, rootOf, sha256, walkFiles } from '../support/index.js';
export class WebSocketSourceDiscovery {
 constructor(options={}){this.app=options.app||null;this.root=path.resolve(options.root||rootOf(this.app));this.directories=(options.directories||['app/Websocket','routes/ws','resources/assets/js/websocket','resources/websocket-studio']).map((entry)=>resolveInside(this.root,entry,'WebSocket source directory'));this.maxFiles=Math.max(1,Number(options.maxFiles)||100000);this.maxSourceBytes=Math.max(1,Number(options.maxSourceBytes)||8*1024*1024);}
 async discover(){const sources=[];const issues=[];for(const directory of this.directories){const files=await walkFiles(directory,{extensions:new Set(['.js','.mjs','.json']),maxFiles:this.maxFiles});for(const file of files){const stat=await fs.stat(file);const relative=path.relative(this.root,file).split(path.sep).join('/');if(stat.size>this.maxSourceBytes){issues.push({code:'WS_SOURCE_TOO_LARGE',severity:'error',file:relative,message:`WebSocket source exceeds ${this.maxSourceBytes} bytes.`});continue;}const bytes=await fs.readFile(file);sources.push({path:relative,kind:classify(relative),bytes:stat.size,checksum:sha256(bytes)});}}return{sources:sources.sort((a,b)=>a.path.localeCompare(b.path)),issues};}
}
function classify(file){if(file.startsWith('routes/ws/'))return'server-route';if(file.includes('/client')||file.startsWith('resources/assets/js/websocket/'))return'client';if(file.includes('/stories/'))return'story';if(file.includes('/scenarios/'))return'scenario';return'definition';}
export default WebSocketSourceDiscovery;
