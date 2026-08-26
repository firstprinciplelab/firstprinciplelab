import { mkdir, copyFile, access } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const ownRoot=resolve(dirname(fileURLToPath(import.meta.url)),'../../../..');
async function exists(path){try{await access(path);return true;}catch{return false;}}
async function copy(source,target,{force=false,dryRun=false}={}){if(!force&&await exists(target))return{status:'skipped',target};if(!dryRun){await mkdir(dirname(target),{recursive:true});await copyFile(source,target);}return{status:dryRun?'planned':'created',target};}
export class EditorInstallCommand{
 static command='editor:install';static description='Publish RawNode Editor Studio assets, view, and configuration.';
 async handle({cwd=process.cwd(),options={},io=console}={}){
  const root=resolve(cwd);const files=[
   ['resources/views/editor/studio.rnv','resources/views/editor/studio.rnv'],
   ['resources/assets/css/editor/studio.css','resources/assets/css/editor/studio.css'],
   ['config/editor.enterprise.js','config/editor.enterprise.js'],
  ];const results=[];for(const[source,target]of files)results.push(await copy(join(ownRoot,source),join(root,target),{force:Boolean(options.force),dryRun:Boolean(options.dryRun)}));
  for(const result of results)io.info?.(`${result.status}: ${result.target}`)??io.log?.(`${result.status}: ${result.target}`);return{ok:true,results};
 }
}
