import { access, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
async function checkFile(path){try{await access(path);return{ok:true,path};}catch(error){return{ok:false,path,message:error.message};}}
export class EditorDoctorCommand{
 static command='editor:doctor';static description='Audit Editor Enterprise bindings, assets, exports, and transport ownership.';
 async handle({app=null,cwd=process.cwd(),io=console}={}){
  const checks=[];for(const file of['package.json','src/editor/index.js','resources/assets/js/editor/enterprise/EditorRealtimeClient.js','resources/assets/js/editor/studio/index.js','resources/assets/css/editor/studio.css','resources/views/editor/studio.rnv'])checks.push({name:`file:${file}`,...await checkFile(resolve(cwd,file))});
  const container=app?.container??app;for(const token of['rawnode.editor.documents','rawnode.editor.transactions','rawnode.routes.http','rawnode.routes.ws','rawnode.view']){let ok=false;for(const method of['has','bound'])if(typeof container?.[method]==='function'){try{ok=Boolean(await container[method](token));if(ok)break;}catch{}}checks.push({name:`binding:${token}`,ok,optional:token==='rawnode.routes.ws'});}
  try{const source=await readFile(resolve(cwd,'resources/assets/js/editor/enterprise/EditorRealtimeClient.js'),'utf8');checks.push({name:'transport:no-native-websocket',ok:!/(?:new\s+WebSocket|globalThis\.WebSocket)/.test(source)});}catch{}
  const failed=checks.filter((x)=>!x.ok&&!x.optional);for(const check of checks)(check.ok?io.info:check.optional?io.warn:io.error)?.(`${check.ok?'PASS':check.optional?'WARN':'FAIL'} ${check.name}`);return{ok:failed.length===0,checks,failed};
 }
}
