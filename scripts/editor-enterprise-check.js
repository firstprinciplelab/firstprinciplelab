import { readdir, readFile, access } from 'node:fs/promises';
import { join, relative, resolve, dirname } from 'node:path';
import { spawn } from 'node:child_process';
import process from 'node:process';

const root=resolve(process.cwd());
async function walk(path){const out=[];for(const entry of await readdir(path,{withFileTypes:true})){if(['node_modules','.git','coverage'].includes(entry.name))continue;const full=join(path,entry.name);if(entry.isDirectory())out.push(...await walk(full));else out.push(full);}return out;}
const exists=async(path)=>{try{await access(path);return true;}catch{return false;}};
const result={ok:true,syntax:[],exports:[],dependencies:[],blocking:[],transport:[]};
const roots=['src/editor/enterprise','resources/assets/js/editor/enterprise','resources/assets/js/editor/studio'].map((x)=>join(root,x)).filter(async(x)=>await exists(x));
const files=(await Promise.all((await Promise.all(roots.map(async x=>await exists(x)?x:null))).filter(Boolean).map(walk))).flat();
const js=files.filter((x)=>x.endsWith('.js'));
function checkSyntax(file){return new Promise((resolveCheck)=>{const child=spawn(process.execPath,['--check',file],{stdio:['ignore','pipe','pipe']});let stderr='';child.stderr.on('data',(x)=>stderr+=x);child.on('close',(code)=>resolveCheck({file:relative(root,file),ok:code===0,error:stderr.trim()}));});}
for(const row of await Promise.all(js.map(checkSyntax))){result.syntax.push(row);if(!row.ok)result.ok=false;}
for(const file of js){const source=await readFile(file,'utf8');for(const match of source.matchAll(/(?:import|export)\s+(?:[^'";]+?\s+from\s+)?['"]([^'"]+)['"]/g)){const spec=match[1];if(!spec.startsWith('.')&&!spec.startsWith('node:')&&!spec.startsWith('#')&&!spec.startsWith('rawnode')){result.dependencies.push({file:relative(root,file),specifier:spec,ok:false});result.ok=false;}}if(/\b(?:readFileSync|writeFileSync|appendFileSync|readdirSync|statSync|execSync|spawnSync)\b/.test(source)){result.blocking.push({file:relative(root,file),ok:false});result.ok=false;}if(!file.endsWith('NativeWebSocketCompatibilityAdapter.js')&&/new\s+(?:globalThis\.)?WebSocket\s*\(/.test(source)){result.transport.push({file:relative(root,file),ok:false});result.ok=false;}}
const pkg=JSON.parse(await readFile(join(root,'package.json'),'utf8'));for(const[key,target]of Object.entries(pkg.exports??{})){if(!['./editor/enterprise','./editor/studio','./editor/transport','./editor/compat'].some((prefix)=>key.startsWith(prefix)))continue;const path=typeof target==='string'?target:target?.import??target?.default;if(typeof path==='string'&&path.startsWith('./')){const ok=await exists(join(root,path));result.exports.push({key,target:path,ok});if(!ok)result.ok=false;}}
console.log(JSON.stringify(result,null,2));if(!result.ok)process.exitCode=1;
