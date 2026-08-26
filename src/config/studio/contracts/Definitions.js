'use strict';

import { assertSafePath, cloneSafe, deepFreeze, isPlainObject } from '../support/index.js';

class BaseDefinition {
  static id = null;
  static version = '1.0.0';
  static kind = 'definition';
  static describe() {
    const id = String(this.id || this.name || '').trim();
    if (!id) throw new TypeError(`${this.name || 'Definition'} requires an id.`);
    return deepFreeze({ kind:this.kind, id, version:String(this.version || '1.0.0'), class:this });
  }
}

export class ConfigSourceDefinition extends BaseDefinition {
  static kind='source'; static path=null; static format='json'; static precedence=100; static environment=null; static local=false; static secret=false; static mutable=false;
  static describe() { const base=super.describe(); const sourcePath=String(this.path || '').trim(); if(!sourcePath) throw new TypeError('ConfigSourceDefinition requires path.'); return deepFreeze({...base,path:sourcePath,format:String(this.format||'json'),precedence:Number(this.precedence)||100,environment:this.environment==null?null:String(this.environment),local:this.local===true,secret:this.secret===true,mutable:this.mutable===true}); }
}
export class ConfigSchemaDefinition extends BaseDefinition {
  static kind='schema'; static namespace=null; static coverage='partial'; static schema=Object.freeze({}); static migrations=Object.freeze([]);
  static describe(){const base=super.describe(); if(!isPlainObject(this.schema||{})) throw new TypeError('Config schema must be a plain object.'); return deepFreeze({...base,namespace:assertSafePath(this.namespace||base.id,'Config schema namespace'),coverage:String(this.coverage||'partial'),schema:cloneSafe(this.schema||{}),migrations:cloneSafe(this.migrations||[])});}
}
export class ConfigPolicyDefinition extends BaseDefinition {
  static kind='policy'; static environments=Object.freeze([]); static rules=Object.freeze({});
  static describe(){const base=super.describe(); return deepFreeze({...base,environments:[...new Set((this.environments||[]).map(String))],rules:isPlainObject(this.rules)?cloneSafe(this.rules):{}});}
}
export class ConfigPatchDefinition extends BaseDefinition {
  static kind='patch'; static operations=Object.freeze([]); static policy=Object.freeze({}); static expiresIn='15m';
  static describe(){const base=super.describe(); if(!Array.isArray(this.operations)) throw new TypeError('Patch operations must be an array.'); return deepFreeze({...base,operations:this.operations.map((op)=>({op:String(op.op),path:assertSafePath(op.path,'Patch path'),value:String(op.op)==='delete'?undefined:cloneSafe(op.value)})),policy:isPlainObject(this.policy)?cloneSafe(this.policy):{},expiresIn:this.expiresIn});}
}
export class ConfigObserverDefinition extends BaseDefinition { static kind='observer'; static events=Object.freeze([]); static paths=Object.freeze([]); static priority=0; static async handle(){} static describe(){const base=super.describe();return deepFreeze({...base,events:[...new Set((this.events||[]).map(String))],paths:[...new Set((this.paths||[]).map(String))],priority:Number(this.priority)||0});}}
export class ConfigPresetDefinition extends BaseDefinition { static kind='preset'; static environment=null; static values=Object.freeze({}); static describe(){const base=super.describe();return deepFreeze({...base,environment:this.environment==null?null:String(this.environment),values:isPlainObject(this.values)?cloneSafe(this.values):{}});}}
export class ConfigStoryDefinition extends BaseDefinition { static kind='story'; static target=null; static state=Object.freeze({}); static expected=Object.freeze({}); static describe(){const base=super.describe();return deepFreeze({...base,target:this.target==null?null:String(this.target),state:isPlainObject(this.state)?cloneSafe(this.state):{},expected:isPlainObject(this.expected)?cloneSafe(this.expected):{}});}}

export default { ConfigSourceDefinition, ConfigSchemaDefinition, ConfigPolicyDefinition, ConfigPatchDefinition, ConfigObserverDefinition, ConfigPresetDefinition, ConfigStoryDefinition };
