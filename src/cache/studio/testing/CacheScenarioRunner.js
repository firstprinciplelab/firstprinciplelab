'use strict';
import { CacheScenario } from './CacheScenario.js';
export class CacheScenarioRunner { constructor(options={}){this.stories=options.stories;this.harness=options.harness||null;} async run(subject,story='default',options={}){const record=await this.stories.get(subject,story);const scenario=new CacheScenario(record);const harness=options.harness||this.harness;const result=typeof options.execute==='function'?await options.execute(scenario,harness):scenario.value;return Object.freeze({ok:true,subject,story,result});} }
export default CacheScenarioRunner;
