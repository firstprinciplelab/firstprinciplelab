'use strict';

import { deepFreeze, identifier, isPlain } from './support.js';

export class CodeVariableContract {
  constructor(name, rule = {}) {
    if (typeof rule === 'string') rule={type:rule};
    if (!isPlain(rule)) throw new TypeError(`Code variable [${name}] must be an object.`);
    this.name=String(name); this.type=String(rule.type || 'any'); this.required=rule.required===true; this.nullable=rule.nullable===true;
    this.enum=Object.freeze([...(rule.enum || [])].map(String)); this.maxBytes=Math.max(1,Number(rule.maxBytes)||65536); this.description=String(rule.description||'');
    deepFreeze(this);
  }
  validate(value) {
    const issues=[];
    if (value === undefined) { if (this.required) issues.push({code:'CODE_VARIABLE_REQUIRED',severity:'error',variable:this.name}); return issues; }
    if (value === null) { if (!this.nullable) issues.push({code:'CODE_VARIABLE_NULL',severity:'error',variable:this.name}); return issues; }
    const type=this.type; let ok=true;
    if (type==='string' || type==='identifier') ok=typeof value==='string'; else if(type==='boolean') ok=typeof value==='boolean'; else if(type==='integer') ok=Number.isSafeInteger(value);
    else if(type==='number') ok=typeof value==='number'&&Number.isFinite(value); else if(type==='array') ok=Array.isArray(value); else if(type==='object') ok=isPlain(value); else if(type==='enum') ok=this.enum.includes(String(value));
    if (!ok) issues.push({code:'CODE_VARIABLE_TYPE',severity:'error',variable:this.name,expected:type});
    if (Buffer.byteLength(JSON.stringify(value)) > this.maxBytes) issues.push({code:'CODE_VARIABLE_BYTES',severity:'error',variable:this.name,maxBytes:this.maxBytes});
    return issues;
  }
  toJSON(){return {name:this.name,type:this.type,required:this.required,nullable:this.nullable,enum:[...this.enum],maxBytes:this.maxBytes,description:this.description};}
}

class Definition {
  static kind='definition'; static id=null; static version='1.0.0'; static metadata=Object.freeze({});
  static common() { return {kind:this.kind,id:identifier(this.id||this.name,`${this.kind} id`),version:String(this.version||'1.0.0'),metadata:isPlain(this.metadata)?{...this.metadata}:{},class:this}; }
}

export class CodeLanguageDefinition extends Definition {
  static kind='language'; static aliases=Object.freeze([]); static extensions=Object.freeze([]); static mimeTypes=Object.freeze([]); static workerSafe=true; static grammarVersion='1';
  static tokenize(source){const value=String(source??'');return value?[{type:'text',value}]:[];}
  static describe(){return deepFreeze({...this.common(),aliases:[...new Set(this.aliases||[])],extensions:[...new Set(this.extensions||[])],mimeTypes:[...new Set(this.mimeTypes||[])],workerSafe:this.workerSafe!==false,grammarVersion:String(this.grammarVersion||'1')});}
}
export class CodeThemeDefinition extends Definition {
  static kind='theme'; static scheme='dark'; static colors=Object.freeze({}); static font=Object.freeze({});
  static describe(){return deepFreeze({...this.common(),scheme:String(this.scheme||'dark'),colors:{...(this.colors||{})},font:{...(this.font||{})}});}
}
export class CodeComponentDefinition extends Definition {
  static kind='component'; static tagName='docs-code'; static sourceMode='inert-text'; static preset='documentation'; static ssr=true; static accessibility=Object.freeze({label:'Code example'});
  static describe(){const tag=String(this.tagName||'');if(!/^[a-z][a-z0-9]*(?:-[a-z0-9]+)+$/.test(tag))throw new TypeError(`Invalid custom-element tag [${tag}].`);return deepFreeze({...this.common(),tagName:tag,sourceMode:String(this.sourceMode||'inert-text'),preset:String(this.preset||'documentation'),ssr:this.ssr!==false,accessibility:{...(this.accessibility||{})}});}
}
export class CodePresetDefinition extends Definition {
  static kind='preset'; static component='docs-code'; static theme='rawnode-auto'; static lineNumbers=true; static wrap=false; static toolbar=Object.freeze(['copy']); static ssr=true;
  static describe(){return deepFreeze({...this.common(),component:String(this.component||'docs-code'),theme:String(this.theme||'rawnode-auto'),lineNumbers:this.lineNumbers!==false,wrap:this.wrap===true,toolbar:[...new Set(this.toolbar||[])],ssr:this.ssr!==false});}
}
export class CodePluginDefinition extends Definition { static kind='plugin'; static hooks=Object.freeze([]); static describe(){return deepFreeze({...this.common(),hooks:[...new Set(this.hooks||[])]});} }
export class CodeRendererDefinition extends Definition { static kind='renderer'; static target='html'; static async render(value){return String(value??'');} static describe(){return deepFreeze({...this.common(),target:String(this.target||'html')});} }
export class CodeStoryDefinition extends Definition { static kind='story'; static target=null; static source=''; static language='text'; static options=Object.freeze({}); static describe(){return deepFreeze({...this.common(),target:String(this.target||''),source:String(this.source??''),language:String(this.language||'text'),options:{...(this.options||{})}});} }
export class CodeFixtureDefinition extends Definition { static kind='fixture'; static language='text'; static scenario='basic'; static source=''; static describe(){return deepFreeze({...this.common(),language:String(this.language||'text'),scenario:String(this.scenario||'basic'),source:String(this.source??'')});} }
export class CodeMarkdownDefinition extends Definition { static kind='markdown'; static component='docs-code'; static defaults=Object.freeze({}); static describe(){return deepFreeze({...this.common(),component:String(this.component||'docs-code'),defaults:{...(this.defaults||{})}});} }
