'use strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { assertSafePath, getPath, readJson, resolveInside, setPath, unsetPath, writeAtomic } from '../support/index.js';
export class ConfigLocalOperations {
  constructor(options={}){this.root=path.resolve(options.root||process.cwd());this.directory=resolveInside(this.root,options.directory||'config/local','Local config directory');}
  fileFor(configPath){return path.join(this.directory,`${assertSafePath(configPath).split('.')[0]}.json`);}
  async planSet(configPath,value){const full=assertSafePath(configPath),module=full.split('.')[0],relative=full===module?null:full.slice(module.length+1),document=await readJson(this.fileFor(full),Object.create(null))||Object.create(null);const before=relative?getPath(document,relative,undefined):document;if(relative)setPath(document,relative,value);else{if(!value||typeof value!=='object')throw new TypeError('Module-root local override must be an object.');Object.keys(document).forEach((key)=>delete document[key]);Object.assign(document,value);}return{operation:'local:set',path:full,file:this.fileFor(full),before,after:value,document};}
  async planUnset(configPath){const full=assertSafePath(configPath),module=full.split('.')[0],relative=full===module?null:full.slice(module.length+1),document=await readJson(this.fileFor(full),Object.create(null))||Object.create(null),before=relative?getPath(document,relative,undefined):document;if(relative)unsetPath(document,relative);return{operation:'local:unset',path:full,file:this.fileFor(full),before,after:undefined,document,removeFile:!relative};}
  async commit(plan){if(plan.removeFile){try{await fs.unlink(plan.file);}catch(error){if(error?.code!=='ENOENT')throw error;}}else await writeAtomic(plan.file,`${JSON.stringify(plan.document,null,2)}\n`,{mode:0o600});return{...plan,document:undefined,committed:true};}
  status(){return{directory:path.relative(this.root,this.directory).split(path.sep).join('/'),format:'json',executableMutation:false};}
}
export default ConfigLocalOperations;
