'use strict';

import fs from 'node:fs/promises';
import path from 'node:path';
import { rootOf, within } from './support.js';

function splitMetadata(value) {
  const out=[]; let token=''; let quote=null; let escape=false;
  for(const character of String(value||'')){
    if(escape){token+=character;escape=false;continue;} if(character==='\\'){escape=true;continue;}
    if(quote){if(character===quote)quote=null;else token+=character;continue;}
    if(character==='"'||character==="'"){quote=character;continue;}
    if(/\s/.test(character)){if(token){out.push(token);token='';}}else token+=character;
  }
  if(token)out.push(token); return out;
}
export function parseCodeMetadata(value='') {
  const metadata=Object.create(null);
  for(const token of splitMetadata(value)){
    const index=token.indexOf('=');
    if(index===-1){metadata[token]=true;continue;}
    const key=token.slice(0,index).trim(); const raw=token.slice(index+1).trim();
    metadata[key]=/^(true|false)$/i.test(raw)?raw.toLowerCase()==='true':/^-?\d+$/.test(raw)?Number(raw):raw;
  }
  return metadata;
}
export function parseLineRanges(value) {
  const numbers=new Set();
  for(const part of String(value??'').split(',').map((v)=>v.trim()).filter(Boolean)){
    const match=/^(\d+)(?:-(\d+))?$/.exec(part); if(!match)throw new TypeError(`Invalid line range [${part}].`);
    const start=Number(match[1]);const end=Number(match[2]||match[1]); if(start<1||end<start||end-start>100000)throw new RangeError(`Invalid line range [${part}].`);
    for(let n=start;n<=end;n+=1)numbers.add(n);
  }
  return [...numbers].sort((a,b)=>a-b);
}
export function compileFence(source, language='text', metadata={}) {
  const meta=typeof metadata==='string'?parseCodeMetadata(metadata):{...(metadata||{})};
  return Object.freeze({
    component:String(meta.component||'docs-code'), source:String(source??''), language:String(meta.language||language||'text'),
    title:meta.title==null?null:String(meta.title), file:meta.file==null?null:String(meta.file), theme:String(meta.theme||'rawnode-auto'),
    lineNumbers:meta.lineNumbers!==false&&meta['line-numbers']!==false, startLine:Number(meta.startLine||meta['start-line']||1),
    highlightedLines:parseLineRanges(meta.highlight||meta.lines||''), wrap:meta.wrap===true, picker:meta.picker===true, ssr:meta.ssr!==false,
  });
}
export function scanMarkdown(text) {
  const source=String(text??'');const fences=[];const pattern=/^```([^\n]*)\n([\s\S]*?)^```\s*$/gm;let match;
  while((match=pattern.exec(source))){const info=match[1].trim();const [language='text',...rest]=splitMetadata(info);fences.push({...compileFence(match[2],language,rest.join(' ')),offset:match.index});}
  return Object.freeze({fences:Object.freeze(fences),count:fences.length});
}
export class CodeRegionResolver {
  constructor(options={}){this.app=options.app||null;this.root=path.resolve(options.root||rootOf(this.app));this.allowed=(options.allowedRoots||['app','src','resources','config','routes','tests']).map((value)=>within(this.root,value));this.maxBytes=Math.max(1,Number(options.maxBytes)||1024*1024);}
  async read(file,region=null){const target=within(this.root,file,'Code source file');if(!this.allowed.some((base)=>target===base||target.startsWith(`${base}${path.sep}`)))throw new Error('Code source file is outside allowed roots.');let real=target;try{real=await fs.realpath(target);}catch{}if(!this.allowed.some((base)=>real===base||real.startsWith(`${base}${path.sep}`)))throw new Error('Code source symlink escapes allowed roots.');const stat=await fs.stat(real);if(stat.size>this.maxBytes)throw new RangeError(`Code source exceeds ${this.maxBytes} bytes.`);const source=await fs.readFile(real,'utf8');if(!region)return {file:path.relative(this.root,real).replaceAll('\\','/'),source};const start=new RegExp(`(?:#|//|/\\*)\\s*region\\s+${String(region).replace(/[.*+?^${}()|[\\]\\]/g,'\\$&')}\\b`,'i');const end=/(?:#|\/\/|\/\*)\s*endregion\b/i;const lines=source.split(/\r?\n/);const first=lines.findIndex((line)=>start.test(line));if(first===-1)throw new Error(`Code region [${region}] was not found.`);let last=-1;for(let i=first+1;i<lines.length;i+=1){if(end.test(lines[i])){last=i;break;}}if(last===-1)throw new Error(`Code region [${region}] is not closed.`);return {file:path.relative(this.root,real).replaceAll('\\','/'),region:String(region),source:lines.slice(first+1,last).join('\n')};}
}
