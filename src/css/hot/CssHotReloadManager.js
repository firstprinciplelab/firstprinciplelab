'use strict';

import { watch } from 'node:fs';
import { readFile, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';

function hash(value){return createHash('sha256').update(value).digest('hex');}
function inside(root,candidate){const relative=path.relative(root,candidate);return relative===''||(!relative.startsWith('..')&&!path.isAbsolute(relative));}

export class CssHotReloadManager {
  constructor(options={}){this.manager=options.manager;this.events=options.events||null;this.root=path.resolve(options.root||process.cwd());this.paths=(options.paths||['resources/css','resources/styles']).map((entry)=>path.resolve(this.root,entry));this.debounceMs=Math.max(0,Number(options.debounceMs||75));this.maxBytes=Math.max(1024,Number(options.maxBytes||2*1024*1024));this.watchers=[];this.pending=new Map();this.started=false;this.metrics=options.metrics||null;}
  start(){if(this.started)return this;this.started=true;for(const root of this.paths){try{const watcher=watch(root,{recursive:true},(_event,file)=>{if(!file)return;const target=path.resolve(root,String(file));this.schedule(target);});watcher.on('error',()=>{});this.watchers.push(watcher);}catch{}}return this;}
  schedule(file){clearTimeout(this.pending.get(file));const timer=setTimeout(()=>{this.pending.delete(file);void this.reload(file);},this.debounceMs);timer.unref?.();this.pending.set(file,timer);}
  async reload(file,options={}){const absolute=path.resolve(file);if(!inside(this.root,absolute))throw Object.assign(new Error('Hot CSS file is outside application root.'),{code:'CSS_HOT_OUTSIDE_ROOT'});const canonical=await realpath(absolute);if(!inside(this.root,canonical))throw Object.assign(new Error('Hot CSS file resolves outside application root.'),{code:'CSS_HOT_SYMLINK_OUTSIDE_ROOT'});const info=await stat(canonical);if(!info.isFile()||info.size>this.maxBytes)return null;const cssText=await readFile(canonical,'utf8');const id=String(options.id||`hot-${hash(path.relative(this.root,canonical)).slice(0,16)}`);const sheet=await this.manager.styleAsync(id,cssText,{scoped:options.scoped===true,collect:false,owner:`hot:${path.relative(this.root,canonical)}`});const envelope=Object.freeze({type:'css:hot:update',id:sheet.id,cssText:sheet.cssText,hash:sheet.hash,file:path.relative(this.root,canonical).split(path.sep).join('/'),at:Date.now()});if(this.events?.dispatch)await this.events.dispatch('css:hot:update',envelope);else this.events?.emit?.('css:hot:update',envelope);this.metrics?.inc?.('hot_reload_total');return envelope;}
  async close(){for(const timer of this.pending.values())clearTimeout(timer);this.pending.clear();for(const watcher of this.watchers)try{watcher.close();}catch{}this.watchers=[];this.started=false;}
  snapshot(){return Object.freeze({started:this.started,paths:Object.freeze([...this.paths]),watchers:this.watchers.length,pending:this.pending.size});}
}
export default CssHotReloadManager;
