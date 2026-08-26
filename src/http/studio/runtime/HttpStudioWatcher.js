'use strict';
import fs from 'node:fs';
import path from 'node:path';
import { rootOf } from '../support/index.js';
export class HttpStudioWatcher {
  constructor(options={}){this.app=options.app||null;this.root=path.resolve(options.root||rootOf(this.app));this.directories=options.directories||['app/Http','routes/http','resources/assets/js/http','resources/http-studio'];this.debounceMs=Math.max(10,Number(options.debounceMs)||100);this.persistent=options.persistent===true;this.callback=options.callback||(()=>{});this.watchers=[];this.timer=null;}
  start(){if(this.watchers.length)return this.status();for(const relative of this.directories){const directory=path.resolve(this.root,relative);if(!fs.existsSync(directory))continue;const onChange=(eventType,filename)=>{clearTimeout(this.timer);this.timer=setTimeout(()=>void this.callback({eventType,filename:filename?String(filename):null,directory}),this.debounceMs);this.timer.unref?.();};try{this.watchers.push(fs.watch(directory,{recursive:true,persistent:this.persistent},onChange));}catch(error){if(error?.code!=='ERR_FEATURE_UNAVAILABLE_ON_PLATFORM')throw error;this.watchers.push(fs.watch(directory,{recursive:false,persistent:this.persistent},onChange));}}return this.status();}
  status(){return{active:this.watchers.length>0,watchers:this.watchers.length,listenerOwned:false,transportOwned:false,backgroundOwned:this.watchers.length>0};}
  async close(){clearTimeout(this.timer);for(const watcher of this.watchers.splice(0))try{watcher.close();}catch{}return true;}
}
export default HttpStudioWatcher;
