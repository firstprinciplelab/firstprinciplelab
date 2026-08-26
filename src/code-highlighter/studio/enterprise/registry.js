'use strict';

import path from 'node:path';
import { importFresh, rootOf, walk } from './support.js';
import { CodeComponentDefinition, CodePresetDefinition, CodeMarkdownDefinition } from './contracts.js';

class DocsCode extends CodeComponentDefinition { static id='docs-code'; static tagName='docs-code'; }
class DocsCodeGroup extends CodeComponentDefinition { static id='docs-code-group'; static tagName='docs-code-group'; }
class CodeDiff extends CodeComponentDefinition { static id='code-diff'; static tagName='code-diff'; static preset='diff'; }
class CodeFile extends CodeComponentDefinition { static id='code-file'; static tagName='code-file'; }
class CodePlayground extends CodeComponentDefinition { static id='code-playground'; static tagName='code-playground'; static ssr=false; }
class CodeTerminal extends CodeComponentDefinition { static id='code-terminal'; static tagName='code-terminal'; static preset='terminal'; }
class DocumentationPreset extends CodePresetDefinition { static id='documentation'; }
class EditorPreset extends CodePresetDefinition { static id='editor'; static component='docs-code'; static toolbar=['copy','language']; }
class DiffPreset extends CodePresetDefinition { static id='diff'; static component='code-diff'; static toolbar=['copy']; }
class TerminalPreset extends CodePresetDefinition { static id='terminal'; static component='code-terminal'; static lineNumbers=false; }
class MarkdownCode extends CodeMarkdownDefinition { static id='markdown-code'; }

export const BUILT_INS=Object.freeze([DocsCode,DocsCodeGroup,CodeDiff,CodeFile,CodePlayground,CodeTerminal,DocumentationPreset,EditorPreset,DiffPreset,TerminalPreset,MarkdownCode]);

export class CodeDefinitionRegistry {
  constructor(options={}){this.app=options.app||null;this.root=path.resolve(options.root||rootOf(this.app));this.paths=(options.paths||['app/CodeHighlighter','resources/code-highlighter/stories']).map((value)=>path.resolve(this.root,value));this.max=Math.max(1,Number(options.max)||10000);this.values=new Map();this.discovered=false;for(const item of BUILT_INS)this.register(item);}
  register(input,{replace=false}={}){const value=typeof input?.describe==='function'?input.describe():input;if(!value?.kind||!value?.id)throw new TypeError('Code definition requires kind and id.');const key=`${value.kind}:${value.id}`;if(this.values.has(key)&&!replace)throw new Error(`Code definition [${key}] already exists.`);if(!this.values.has(key)&&this.values.size>=this.max)throw new RangeError(`Code definitions exceed ${this.max}.`);this.values.set(key,value);return value;}
  get(id,kind=null){if(kind)return this.values.get(`${kind}:${id}`)||null;const matches=[...this.values.values()].filter((value)=>value.id===id);return matches.length===1?matches[0]:null;}
  all(kind=null){return [...this.values.values()].filter((value)=>!kind||value.kind===kind).sort((a,b)=>`${a.kind}:${a.id}`.localeCompare(`${b.kind}:${b.id}`));}
  async discover(){const issues=[];for(const root of this.paths){for(const file of await walk(root,new Set(['.js','.mjs']),this.max*3)){try{const mod=await importFresh(file);const candidate=[mod.default,...Object.values(mod)].find((value)=>typeof value==='function'&&typeof value.describe==='function');if(candidate)this.register(candidate);}catch(error){issues.push({code:'HIGHLIGHTER_DEFINITION_LOAD_FAILED',severity:'error',file,message:error.message});}}}this.discovered=true;return {definitions:this.values.size,issues};}
}
export class CodeComponentRegistry { constructor(registry){this.registry=registry;} all(){return this.registry.all('component');} get(id){return this.registry.get(id,'component');} }
export class CodePresetRegistry { constructor(registry){this.registry=registry;} all(){return this.registry.all('preset');} get(id){return this.registry.get(id,'preset');} }
