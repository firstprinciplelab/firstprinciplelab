'use strict';
export class ConfigValueRegistry {
  constructor(registry){this.registry=registry;}
  all(){const output=[];for(const module of this.registry.modules())for(const contract of Object.values(module.values||{}))output.push({module:module.id,namespace:module.namespace,coverage:module.coverage,contract});return output.sort((a,b)=>a.contract.fullPath.localeCompare(b.contract.fullPath));}
  get(configPath){return this.all().find((entry)=>entry.contract.fullPath===String(configPath))||null;}
  sensitivePaths(){return this.all().filter((entry)=>entry.contract.sensitive).map((entry)=>entry.contract.fullPath);}
}
export default ConfigValueRegistry;
