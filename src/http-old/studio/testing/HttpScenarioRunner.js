'use strict';
export class HttpScenarioRunner { constructor(options={}){this.manager=options.manager;} async run(scenario,options={}){const value=typeof scenario?.describe==='function'?scenario.describe():scenario;if(!value?.simulation)throw new TypeError('HTTP scenario requires a simulation.');const result=await this.manager.simulate(value.simulation,{...value.state,...options});const ok=result.ok&&matches(result.result,value.expected);return{ok,scenario:value.id||null,result,expected:value.expected||{}};} }
function matches(actual,expected){for(const [key,value] of Object.entries(expected||{}))if(actual?.[key]!==value)return false;return true;}
export default HttpScenarioRunner;
