'use strict';
export class WebSocketScenarioRunner { constructor(options={}){this.manager=options.manager;} async run(input){const scenario=typeof input?.describe==='function'?input.describe():input;const results=[];for(const step of scenario.steps||[]){const type=step.type||'basic';results.push(await this.manager.simulation.simulate(type,step));}const ok=results.every((entry)=>entry.ok);return{id:scenario.id||'scenario',ok,completed:true,steps:results};} }
export default WebSocketScenarioRunner;
