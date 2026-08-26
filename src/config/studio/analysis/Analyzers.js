'use strict';

export class ConfigOwnershipAnalyzer {
  async analyze({registry}){const owners=new Map(),issues=[];for(const module of registry.modules())for(const contract of Object.values(module.values||{})){const list=owners.get(contract.fullPath)||[];list.push(module.id);owners.set(contract.fullPath,list);}for(const [path,modules] of owners)if(modules.length>1)issues.push({code:'CONFIG_OWNERSHIP_COLLISION',severity:'error',path,message:`Config path [${path}] is claimed by [${modules.join(', ')}].`});return{owners:Object.fromEntries([...owners].sort(([a],[b])=>a.localeCompare(b))),issues};}
}

function visit(node,graph,visiting,visited,stack,cycles){if(visiting.has(node)){const index=stack.indexOf(node);cycles.push([...stack.slice(index),node]);return;}if(visited.has(node))return;visiting.add(node);stack.push(node);for(const child of graph.get(node)||[])visit(child,graph,visiting,visited,stack,cycles);stack.pop();visiting.delete(node);visited.add(node);}
export class ConfigDependencyGraph {
  async analyze({registry}){const graph=new Map(),known=new Set(registry.modules().map((m)=>m.id)),issues=[];for(const module of registry.modules()){const deps=[...(module.dependencies||[])];graph.set(module.id,deps);for(const dep of deps)if(!known.has(dep))issues.push({code:'CONFIG_DEPENDENCY_MISSING',severity:'warning',module:module.id,message:`Config module [${module.id}] depends on unmodeled module [${dep}].`});}const cycles=[];const visited=new Set();for(const node of graph.keys())visit(node,graph,new Set(),visited,[],cycles);for(const cycle of cycles)issues.push({code:'CONFIG_DEPENDENCY_CYCLE',severity:'error',message:`Config dependency cycle: ${cycle.join(' -> ')}.`});return{graph:Object.fromEntries([...graph]),cycles,issues};}
}

export class ConfigSecurityScanner {
  async analyze({registry}){const issues=[];for(const module of registry.modules())for(const contract of Object.values(module.values||{})){if(contract.sensitive&&contract.default!==undefined&&contract.default!==null)issues.push({code:'CONFIG_SECRET_LITERAL',severity:'error',module:module.id,path:contract.fullPath,message:`Sensitive config [${contract.fullPath}] contains a literal default.`});if(contract.lifecycle!=='reloadable'&&contract.mutableBy.includes('runtime'))issues.push({code:'CONFIG_RUNTIME_LIFECYCLE_MISMATCH',severity:'error',module:module.id,path:contract.fullPath,message:`Config [${contract.fullPath}] permits runtime mutation but lifecycle is [${contract.lifecycle}].`});if(contract.scope==='tenant'&&!module.policies?.tenantResolverRequired)issues.push({code:'CONFIG_TENANT_RESOLVER_UNDECLARED',severity:'warning',module:module.id,path:contract.fullPath,message:`Tenant config [${contract.fullPath}] does not require a trusted resolver.`});}return{issues};}
}

export class ConfigLifecycleAnalyzer {
  async analyze({registry}){const output={bootstrap:[],restart:[],reloadable:[],rotatable:[],diagnostic:[],issues:[]};for(const module of registry.modules())for(const contract of Object.values(module.values||{}))(output[contract.lifecycle]||output.restart).push(contract.fullPath);for(const key of ['bootstrap','restart','reloadable','rotatable','diagnostic'])output[key].sort();return output;}
}
