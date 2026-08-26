import { mkdir, writeFile, access } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
const safe=(value)=>String(value??'').trim().replace(/[^A-Za-z0-9_-]+/g,'-').replace(/^-+|-+$/g,'');
const pascal=(value)=>safe(value).split(/[-_]/).filter(Boolean).map((x)=>x[0].toUpperCase()+x.slice(1)).join('');
async function exists(path){try{await access(path);return true;}catch{return false;}}
export class MakeEditorExtensionCommand{
 static command='make:editor-extension';static description='Scaffold a compiled RawNode Editor extension.';
 async handle({args=[],options={},cwd=process.cwd(),io=console}={}){
  const name=safe(args[0]??options.name);if(!name)throw new Error('Extension name is required.');const className=`${pascal(name)}EditorExtension`;const target=resolve(cwd,options.path??`app/Editor/Extensions/${className}.js`);if(await exists(target)&&!options.force)throw new Error(`${target} already exists.`);
  const source=`export const ${className} = Object.freeze({\n  name: 'app.${name.toLowerCase()}',\n  version: '1.0.0',\n  dependencies: ['rawnode.core'],\n  nodes: [],\n  marks: [],\n  commands: [],\n  hooks: {\n    async 'transaction:before'(transaction, context) {\n      return transaction;\n    },\n  },\n});\n\nexport default ${className};\n`;
  if(!options.dryRun){await mkdir(dirname(target),{recursive:true});await writeFile(target,source,{flag:options.force?'w':'wx'});}io.info?.(`${options.dryRun?'would create':'created'}: ${target}`)??io.log?.(target);return{ok:true,target,source};
 }
}
